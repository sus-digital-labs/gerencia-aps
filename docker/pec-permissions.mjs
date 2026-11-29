import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { relative, join } from "node:path";
const policyPath = existsSync("/rules/pec-select-policy.json") ? "/rules/pec-select-policy.json" : "/repo/docker/pec-select-policy.json";
const policyText = readFileSync(policyPath, "utf8");
const policy = JSON.parse(policyText);
// Na réplica do PEC, a conta é a de leitura fornecida pelo responsável; a política SELECT continua a mesma.
const replica = process.env.SUS_PEC_REPLICA === "1";
const role = process.env.SUS_PEC_ROLE ?? "sus_analytics_web_anton254";
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role) || (!replica && role !== "sus_analytics_web_anton254")) throw new Error("Conta PEC incompatível.");
if (policy.authorization.confirmed !== true || policy.permissions.SELECT !== true ||
    ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "DDL"].some(operation => policy.permissions[operation] !== false) ||
    policy.tables.authorized !== true || policy.tables.scope !== "all_relations_in_schema" ||
    policy.tables.includeCurrent !== true || policy.tables.includeFutureForExistingOwners !== true ||
    policy.target.container !== "pec-anton223-db" || policy.target.dataDirectory !== "/srv/databases/pec-anton223-local" || policy.target.database !== "esus" ||
    policy.target.schema !== "public" || policy.target.role !== "sus_analytics_web_anton254") {
  throw new Error("Política local incompatível.");
}
if (process.argv.includes("--verify-policy")) process.exit(0);
let input = "";
for await (const chunk of process.stdin) input += chunk;
const metadata = JSON.parse(input);
const usage = new Map();
function discover(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) discover(path);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      const source = readFileSync(path, "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [name] of source.matchAll(/\b(?:tb|ta|rl|tl)_[a-z0-9_]+\b/g)) {
        const files = usage.get(name) ?? new Set();
        files.add(relative("/repo", path));
        usage.set(name, files);
      }
    }
  }
}
discover("/repo/apps/backend/local");
const entries = new Map(metadata.tables.map(table => [table.name, table]));
const names = [...new Set([...entries.keys(), ...usage.keys()])].sort();
const tables = names.map(name => {
  const table = entries.get(name);
  return {
    name, schema: policy.target.schema, authorized: true, permissions: ["SELECT"],
    usedByApplication: usage.has(name), sourceFiles: [...(usage.get(name) ?? [])].sort(),
    present: Boolean(table), kind: table?.kind ?? null, owner: table?.owner ?? null,
    columns: table?.columns ?? [], effective: table?.effective ?? { select: false, dml: false },
  };
});
const catalog = {
  schema: "sus-analytics-web.pec-table-catalog.v1", generatedAt: new Date().toISOString(),
  target: { ...policy.target, role, mode: replica ? "replica" : "local-copy" }, authorization: policy.authorization,
  policySha256: createHash("sha256").update(policyText).digest("hex"),
  applicationAuthorization: policy.applicationAuthorization,
  summary: {
    presentTables: metadata.tables.length, usedTables: usage.size,
    presentUsedTables: tables.filter(table => table.usedByApplication && table.present).length,
    selectDenied: tables.filter(table => table.present && !table.effective.select).length,
    dmlGranted: tables.filter(table => table.present && table.effective.dml).length,
  },
  effectiveRole: metadata.role, defaultPrivileges: metadata.defaults, tables,
};
if (catalog.summary.selectDenied || catalog.summary.dmlGranted) throw new Error("Concessões efetivas incompatíveis com a política SELECT.");
for (const [name, contents] of [["pec-select-policy.json", policyText], ["pec-table-catalog.json", JSON.stringify(catalog, null, 2) + "\n"]]) {
  const tmp = "/rules/" + name + ".tmp";
  writeFileSync(tmp, contents, { mode: 0o600 });
  renameSync(tmp, "/rules/" + name);
}
console.log(JSON.stringify(catalog.summary));
