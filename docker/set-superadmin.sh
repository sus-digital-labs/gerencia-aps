#!/usr/bin/env bash
# Concede ou retira o superadmin nominal de uma conta do perfil local, pelo servidor (nunca pela interface).
# Uso: bash docker/set-superadmin.sh <id-da-conta ou prefixo de 8+ caracteres> [--revoke]
# Faz backup de users.json, grava de forma atômica e registra a mudança em access-audit.ndjson.
# Não imprime nome, e-mail, CPF ou senha.
set -euo pipefail
container=${SUS_APP_CONTAINER:-sus-analytics-web-anton254-app-1}
target=${1:-}
mode=${2:-grant}
[[ $target =~ ^[0-9a-f-]{8,36}$ ]] || { echo "Informe o id da conta (8 a 36 caracteres hexadecimais)." >&2; exit 2; }
[[ $mode == grant || $mode == --revoke ]] || { echo "Segundo argumento aceito: --revoke" >&2; exit 2; }
docker exec -i -e TARGET="$target" -e MODE="$mode" "$container" node - <<'NODE'
const fs = require("fs");
const path = "/run/acs-state/users.json";
const raw = fs.readFileSync(path, "utf8");
const users = JSON.parse(raw);
const matches = users.filter(user => user.id.startsWith(process.env.TARGET));
if (matches.length !== 1) { console.error(matches.length ? "Prefixo ambíguo: use mais caracteres." : "Conta não encontrada."); process.exit(1); }
const user = matches[0];
const grant = process.env.MODE === "grant";
if (grant && user.status !== "active") { console.error("A conta precisa estar ativa."); process.exit(1); }
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
fs.writeFileSync(`${path}.bak-${stamp}`, raw, { mode: 0o600, flag: "wx" });
if (grant) user.superadmin = true; else delete user.superadmin;
user.updatedAt = new Date().toISOString();
const tmp = `${path}.tmp-${process.pid}`;
fs.writeFileSync(tmp, JSON.stringify(users) + "\n", { mode: 0o600, flag: "wx" });
fs.renameSync(tmp, path);
fs.appendFileSync("/run/acs-state/access-audit.ndjson", JSON.stringify({ at: user.updatedAt, actor: "operador-cli", role: "admin",
  resource: grant ? "/local/users/superadmin/grant" : "/local/users/superadmin/revoke", cnes: user.cnes, target: user.id, result: "allowed" }) + "\n", { mode: 0o600 });
console.log(`${grant ? "Superadmin concedido" : "Superadmin retirado"} para a conta ${user.id.slice(0, 8)}; backup users.json.bak-${stamp}.`);
NODE
