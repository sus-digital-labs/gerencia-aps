import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";
import {
  apiPathAllowed, authorizeResourceScope, buildAuditEntry, canonicalApiPath,
  createApiRbacMiddleware, exportFormatFromHeader, isAllowedHost, matchesSameOrigin,
  nominalRoutePaths, parseAllowedHosts, requestScheme, resolveRequestExportFormat,
  unitsForResource,
} from "./access";
import { feedbackReadIds, feedbackViews } from "@shared/feedback-consultas";
import { csvCell } from "@shared/local-csv";
import { DEFAULT_RBAC_MATRIX, pagePermissionByPath } from "@shared/rbac";
import { apiRequirement, satisfies } from "@shared/rbac-access";
import { canAssignProfile, canGrantPermissions, hasPermission } from "./rbac";
import type { LocalPrincipal } from "./users";
import * as pecDirectory from "./pec-directory";
import { contributionRequestSchema, loadContributions } from "./nominal";
import { isEapAutoCreditedPractice, practiceDisplayText } from "@/local/nominal";
import { buildC7CompositionRows, canOpenNominalForResult } from "@/local/indicator";

const req = (path: string) => apiRequirement(path)?.[0]?.[0] ?? null;

describe("Caminho canônico da API", () => {
  it("aceita as rotas do perfil local na forma exata", () => {
    for (const path of ["/", "/local/roster", "/local/contributions", "/local/acs/timeline", "/local/reports/producao.csv",
      "/local/rbac/admin_esus_pec/reset", "/local/users/4f1c2b7e-3a1d-4c55-9e0e-2b7d9c1a8f00/approve", "/local/saude-bucal/ceo",
      "/local/deda/notes/4f1c2b7e-3a1d-4c55-9e0e-2b7d9c1a8f00", "/local/feedback/pbf-criancas-mulheres", "/oauth/callback"]) {
      expect(canonicalApiPath(path), path).toBe(true);
    }
  });

  it("recusa variações que o Express casaria e o RBAC ou a auditoria não reconheceriam", () => {
    for (const path of ["/local/Roster", "/LOCAL/roster", "/local/roster/", "/local//roster", "/local/./roster", "/local/acs/../roster",
      "/local/rost%65r", "/local/roster%2f", "/local/ACS/timeline", "/local/contributions/", "/local/indicators/", "", "//", "/local/roster;x"]) {
      expect(canonicalApiPath(path), path).toBe(false);
      expect(apiPathAllowed(path), path).toBe(false);
    }
  });

  it("deixa passar só o tRPC local, inclusive em lote, e nada mais fora da forma canônica", () => {
    expect(apiPathAllowed("/trpc/auth.me")).toBe(true);
    expect(apiPathAllowed("/trpc/auth.me,auth.logout")).toBe(true);
    for (const path of ["/trpc/", "/trpc/../local/roster", "/trpc/auth.me/", "/TRPC/auth.me", "/trpc/auth%2eme"]) {
      expect(apiPathAllowed(path), path).toBe(false);
    }
  });

  it("toda rota nominal auditada está na forma canônica e exige permissão RBAC", () => {
    for (const path of nominalRoutePaths) {
      expect(canonicalApiPath(path), path).toBe(true);
      expect(apiRequirement(path), path).not.toBeNull();
    }
  });
});

describe("Permissão RBAC das rotas de dados", () => {
  it("cobre os caminhos realmente servidos e as sub-rotas de cada tela", () => {
    expect(req("/local/upa/classificacao")).toBe("page:upa-classificacao");
    expect(req("/local/upa/unidades")).toBe("page:upa-classificacao");
    expect(req("/local/territorial/avaliacoes")).toBe("page:avaliacao-atendimento");
    expect(req("/local/saude-bucal/ceo/unidades")).toBe("page:ceo");
    expect(req("/local/workspaces/visits")).toBe("page:cidadaos-visitados");
    expect(req("/local/workspaces/visits/detail")).toBe("page:cidadaos-visitados");
    expect(req("/local/workspaces/families")).toBe("page:familias-visitadas");
    expect(req("/local/workspaces/follow-up/detail")).toBe("page:acompanhamento");
    expect(req("/local/workspaces/follow-up/score")).toBe("page:acompanhamento");
    expect(req("/local/workspacesx/visits")).toBeNull();
    expect(req("/local/feedback/inexistente")).toBeNull();
    expect(req("/local/feedback/__proto__")).toBeNull();
  });

  it("exige nas consultas do Feedback a mesma permissão que a tela usa, e toda consulta tem permissão", () => {
    for (const view of feedbackReadIds) {
      const key = pagePermissionByPath[feedbackViews[view].path];
      expect(key, view).toBeTruthy();
      expect(apiRequirement(`/local/feedback/${view}`), view).toEqual([[key]]);
    }
    expect(req("/local/feedback/dose-imunizante")).toBe("page:dose-imunizante");
    expect(req("/local/feedback/tria")).toBe("module:tria");
    expect(req("/local/feedback/aedes")).toBe("module:aedes-aegypti");
  });
});

describe("Proxy reverso HTTPS e sameOrigin", () => {
  it("aceita hosts configurados válidos e ignora entradas inválidas", () => {
    const allowed = parseAllowedHosts(" App.Example.Test , invalid host, https://bad.test, outro.example.test:8443 ");
    expect([...allowed]).toEqual(["app.example.test", "outro.example.test:8443"]);
    expect(isAllowedHost("127.0.0.1:18185", allowed)).toBe(true);
    expect(isAllowedHost("localhost:3000", allowed)).toBe(true);
    expect(isAllowedHost("app.example.test", allowed)).toBe(true);
    expect(isAllowedHost("intruso.example.test", allowed)).toBe(false);
  });

  it("valida origem HTTPS apenas para hosts de proxy autorizados", () => {
    const allowed = parseAllowedHosts("app.example.test");
    expect(requestScheme("127.0.0.1:18185", "https", allowed)).toBe("http");
    expect(requestScheme("app.example.test", "https, http", allowed)).toBe("https");
    expect(matchesSameOrigin("https://app.example.test", "app.example.test", "https", allowed)).toBe(true);
    expect(matchesSameOrigin("http://app.example.test", "app.example.test", "https", allowed)).toBe(false);
    expect(matchesSameOrigin("https://evil.example.test", "app.example.test", "https", allowed)).toBe(false);
    expect(matchesSameOrigin("http://127.0.0.1:18185", "127.0.0.1:18185", "https", allowed)).toBe(true);
    expect(matchesSameOrigin("https://127.0.0.1:18185", "127.0.0.1:18185", "https", allowed)).toBe(false);
  });
});

describe("Anti-escalada na administração de contas", () => {
  const gestor = { role: "user" as const, permissions: ["page:lista-nominal", "page:eventos-visita", "admin:users", "feature:deda"] };
  it("só concede permissões que quem concede tem, e nunca as administrativas", () => {
    expect(canGrantPermissions(gestor, ["page:lista-nominal", "feature:deda"])).toBe(true);
    expect(canGrantPermissions(gestor, ["page:lista-nominal", "page:ceo"])).toBe(false);
    expect(canGrantPermissions(gestor, ["admin:users"])).toBe(false);
    expect(canGrantPermissions({ role: "admin" }, ["admin:users", "admin:permissions"])).toBe(true);
  });
  it("não atribui perfis administrativos nem mais amplos", () => {
    expect(canAssignProfile(gestor, "admin_esus_pec")).toBe(false);
    expect(canAssignProfile(gestor, "gerente_coordenador")).toBe(false);
    expect(canAssignProfile(gestor, "perfil-inexistente")).toBe(false);
    expect(canAssignProfile({ role: "admin" }, "admin_esus_pec")).toBe(true);
  });
});

describe("Limites de cadastro e login", () => {
  it("consultar não cria entrada, bloqueia só a chave que estourou e respeita o teto de chaves", async () => {
    const { WindowLimiter } = await import("./rate-limit");
    const limiter = new WindowLimiter(2, 60_000, 3);
    expect(limiter.blockedFor("a", 0)).toBe(0);
    limiter.hit("a", 0); limiter.hit("a", 0);
    expect(limiter.blockedFor("a", 1_000)).toBe(59);
    expect(limiter.blockedFor("b", 1_000)).toBe(0);
    expect(limiter.blockedFor("a", 60_000)).toBe(0);
    for (const key of ["b", "c", "d"]) limiter.hit(key, 2_000);
    expect(limiter.blockedFor("a", 2_000)).toBe(0);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const nominalResources = ["Visualizar prontuário"];
const allTeamResources = [
  "Visualizar prontuário",
  "Gestão de cadastros/Visualizar cadastro individual",
  "Gestão de cadastros/Acompanhamento do território",
  "Acompanhamentos/Condições de saúde",
  "Relatórios",
  "Relatórios/Produção/Visita domiciliar",
];

function makeUser(overrides: Partial<LocalPrincipal>): LocalPrincipal {
  return {
    id: "user-sintetico-1",
    name: "Profissional Sintético",
    email: "profissional@example.test",
    role: "user",
    cnes: "1111111",
    profession: "Enfermeiro",
    permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro],
    ...overrides,
  };
}

describe("Autorização territorial por CNES e INE (authorizeResourceScope)", () => {
  const routesToProtect = [
    "/local/roster",
    "/local/contributions",
    "/local/contributions/detail",
    "/local/quality-list",
    "/local/territory",
    "/local/womens-health",
    "/local/vigilance",
    "/local/acs/overview",
    "/local/acs/timeline",
    "/local/acs/tasks",
    "/local/reports/producao",
    "/local/reports/comparativo",
  ] as const;

  it("permite admin/superadmin e gestor municipal (ine: null em múltiplas unidades)", () => {
    const admin = makeUser({ role: "admin", cnes: null, pecIdentity: undefined });
    expect(authorizeResourceScope(admin, "/local/contributions", { cnes: "1111111", ine: "0000000001" })).toEqual({
      allowed: true,
      cnes: "1111111",
      ine: "0000000001",
    });

    const municipal = makeUser({
      pecIdentity: {
        professionalId: "10",
        name: "Gestor Municipal Sintético",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: null, cbo: null, profession: null, profiles: ["Gestor"], resources: allTeamResources },
          { cnes: "2222222", unit: "UBS 2", ine: null, cbo: null, profession: null, profiles: ["Gestor"], resources: allTeamResources },
        ],
      },
    });
    for (const path of routesToProtect) {
      expect(authorizeResourceScope(municipal, path, { cnes: "1111111", ine: "0000000001" }).allowed, path).toBe(true);
      expect(authorizeResourceScope(municipal, path, { cnes: "2222222", ine: "0000000009" }).allowed, path).toBe(true);
      expect(authorizeResourceScope(municipal, path, { cnes: "3333333", ine: "0000000001" }).allowed, path).toBe(false);
    }
  });

  it("permite lotação de unidade (ine: null) apenas dentro da própria CNES", () => {
    const unitManager = makeUser({
      cnes: "1111111",
      pecIdentity: {
        professionalId: "20",
        name: "Gerente UBS Sintética",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: null, cbo: null, profession: null, profiles: ["Gerente"], resources: allTeamResources },
        ],
      },
    });
    for (const path of routesToProtect) {
      expect(authorizeResourceScope(unitManager, path, { cnes: "1111111", ine: "0000000001" })).toEqual({
        allowed: true,
        cnes: "1111111",
        ine: "0000000001",
      });
      expect(authorizeResourceScope(unitManager, path, { cnes: "1111111", ine: "0000000002" }).allowed).toBe(true);
      expect(authorizeResourceScope(unitManager, path, { cnes: "2222222", ine: "0000000001" }).allowed).toBe(false);
    }
  });

  it("restringe profissional de equipe única à sua INE em todas as rotas nominais e relatórios", () => {
    const singleTeam = makeUser({
      cnes: "1111111",
      pecIdentity: {
        professionalId: "30",
        name: "Enfermeira Equipe 1",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: "223565", profession: "Enfermeiro", profiles: ["eSF"], resources: allTeamResources },
        ],
      },
    });
    for (const path of routesToProtect) {
      expect(authorizeResourceScope(singleTeam, path, { cnes: "1111111", ine: "0000000001" }), path).toEqual({
        allowed: true,
        cnes: "1111111",
        ine: "0000000001",
      });
      expect(authorizeResourceScope(singleTeam, path, { cnes: "1111111", ine: "0000000002" }), path).toEqual({
        allowed: false,
      });
      expect(authorizeResourceScope(singleTeam, path, { cnes: "2222222", ine: "0000000001" }), path).toEqual({
        allowed: false,
      });
    }
  });

  it("isola múltiplas equipes com recursos distintos e respeita recurso de visitas em /local/acs/directory", () => {
    const multiTeam = makeUser({
      cnes: "1111111",
      pecIdentity: {
        professionalId: "40",
        name: "Profissional Multi-Equipe",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: "223565", profession: "Enfermeiro", profiles: ["Relatórios"], resources: ["Relatórios"] },
          { cnes: "1111111", unit: "UBS 1", ine: "0000000002", cbo: "223565", profession: "Enfermeiro", profiles: ["Nominal"], resources: nominalResources },
          { cnes: "2222222", unit: "UBS 2", ine: "0000000003", cbo: "515105", profession: "ACS", profiles: ["ACS"], resources: ["Relatórios/Produção/Visita domiciliar"] },
        ],
      },
    });

    expect(authorizeResourceScope(multiTeam, "/local/contributions", { cnes: "1111111", ine: "0000000002" }).allowed).toBe(true);
    expect(authorizeResourceScope(multiTeam, "/local/contributions", { cnes: "1111111", ine: "0000000001" }).allowed).toBe(false);
    expect(authorizeResourceScope(multiTeam, "/local/reports/producao", { cnes: "1111111", ine: "0000000001" }).allowed).toBe(true);
    expect(authorizeResourceScope(multiTeam, "/local/reports/producao", { cnes: "1111111", ine: "0000000002" }).allowed).toBe(false);
    // /local/acs/directory exige "Relatórios/Produção/Visita domiciliar" e não vaza CNES 1111111
    expect(unitsForResource(multiTeam, "/local/acs/directory")).toEqual(["2222222"]);
  });

  it("trata omissão de ine em /local/acs/timeline e relatórios conforme lotação (unidade vs 1 equipe vs multi-equipe)", () => {
    const unitUser = makeUser({
      pecIdentity: {
        professionalId: "51",
        name: "Unidade",
        assignments: [{ cnes: "1111111", unit: "UBS 1", ine: null, cbo: null, profession: null, profiles: [], resources: allTeamResources }],
      },
    });
    expect(authorizeResourceScope(unitUser, "/local/acs/timeline", { cnes: "1111111" })).toEqual({ allowed: true, cnes: "1111111" });
    expect(authorizeResourceScope(unitUser, "/local/reports/producao", { cnes: "1111111" })).toEqual({ allowed: true, cnes: "1111111" });

    const oneTeamUser = makeUser({
      pecIdentity: {
        professionalId: "52",
        name: "Equipe Única",
        assignments: [{ cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: null, profession: null, profiles: [], resources: allTeamResources }],
      },
    });
    expect(authorizeResourceScope(oneTeamUser, "/local/acs/timeline", { cnes: "1111111" })).toEqual({
      allowed: true,
      cnes: "1111111",
      ine: "0000000001",
    });
    expect(authorizeResourceScope(oneTeamUser, "/local/reports/producao", { cnes: "1111111" })).toEqual({
      allowed: true,
      cnes: "1111111",
      ine: "0000000001",
    });

    const twoTeamUser = makeUser({
      pecIdentity: {
        professionalId: "53",
        name: "Duas Equipes",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: null, profession: null, profiles: [], resources: allTeamResources },
          { cnes: "1111111", unit: "UBS 1", ine: "0000000002", cbo: null, profession: null, profiles: [], resources: allTeamResources },
        ],
      },
    });
    expect(authorizeResourceScope(twoTeamUser, "/local/acs/timeline", { cnes: "1111111" })).toEqual({ allowed: false });
    expect(authorizeResourceScope(twoTeamUser, "/local/reports/producao", { cnes: "1111111" })).toEqual({ allowed: false });
  });

  it("mantém conta local sem pecIdentity restrita ao próprio user.cnes", () => {
    const localOnly = makeUser({ cnes: "1111111", pecIdentity: undefined });
    expect(authorizeResourceScope(localOnly, "/local/contributions", { cnes: "1111111", ine: "0000000001" })).toEqual({
      allowed: true,
      cnes: "1111111",
      ine: "0000000001",
    });
    expect(authorizeResourceScope(localOnly, "/local/contributions", { cnes: "2222222", ine: "0000000001" })).toEqual({
      allowed: false,
    });
  });

  it("filtro de microárea não amplia escopo territorial e autorização de ine não substitui validação 70/76", async () => {
    const teamUser = makeUser({
      cnes: "1111111",
      pecIdentity: {
        professionalId: "60",
        name: "Enfermeira eSB",
        assignments: [
          { cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: "223208", profession: "Cirurgião Dentista", profiles: ["eSB"], resources: allTeamResources },
        ],
      },
    });
    // Microárea válida na query continua restrita à mesma (cnes, ine) autorizada
    const parsed = contributionRequestSchema.parse({ cnes: "1111111", ine: "0000000001", code: "C2", month: "2026-06", area: "01" });
    expect(parsed.area).toBe("01");
    expect(authorizeResourceScope(teamUser, "/local/contributions", { cnes: "1111111", ine: "0000000002" }).allowed).toBe(false);
    expect(authorizeResourceScope(teamUser, "/local/contributions", { cnes: "1111111", ine: "0000000001" }).allowed).toBe(true);

    // Mesmo com INE autorizado, C2 exige equipe tipo 70/76 (equipe 71 eSB é recusada com FORBIDDEN)
    vi.spyOn(pecDirectory, "requireActiveTeam").mockResolvedValueOnce({
      cnes: "1111111",
      ine: "0000000001",
      name: "Equipe eSB",
      unitName: "UBS 1",
      typeCode: "71",
      hasRoster: true,
    });
    await expect(loadContributions(parsed)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "O indicador selecionado não se aplica a esta equipe.",
    });
  });
});

describe("Auditoria, exportação CSV e helpers seguros de UI/CSV", () => {
  it("diferencia perfis com page:lista-nominal sem feature:reports-export para bloqueio 403 de export=csv", () => {
    const contribReq = apiRequirement("/local/contributions");
    for (const profileId of ["acs", "recepcionista", "ace", "farmacia_outros"] as const) {
      const permissions = DEFAULT_RBAC_MATRIX[profileId];
      expect(satisfies(permissions, contribReq), profileId).toBe(true);
      expect(hasPermission({ role: "user", permissions }, "feature:reports-export"), profileId).toBe(false);
    }
    expect(hasPermission({ role: "user", permissions: DEFAULT_RBAC_MATRIX.enfermeiro }, "feature:reports-export")).toBe(true);
    expect(exportFormatFromHeader(" csv ")).toBe("csv");
    expect(exportFormatFromHeader("json, CSV")).toBe("csv");
    expect(exportFormatFromHeader("json")).toBeUndefined();
    expect(resolveRequestExportFormat("/local/contributions", "csv", undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", "CSV", undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", " csv ", undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", ["csv"], undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", ["json", " CSV "], undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", ["", "json"], undefined)).toBeUndefined();
    expect(resolveRequestExportFormat("/local/acs/timeline", undefined, "CSV")).toBe("csv");
    expect(resolveRequestExportFormat("/local/reports/producao.csv", undefined, undefined)).toBe("csv");
    expect(resolveRequestExportFormat("/local/contributions", undefined, undefined)).toBeUndefined();
  });

  it("bloqueia GET /api/local/contributions?...&export=CSV e array sem feature:reports-export com 403 e auditoria { export: 'csv' }", async () => {
    const recep = makeUser({ id: "recep-1", permissions: [...DEFAULT_RBAC_MATRIX.recepcionista] });
    const enf = makeUser({ id: "enf-1", permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro] });
    let currentUser = recep;
    const audits: Array<ReturnType<typeof buildAuditEntry>> = [];

    const app = express();
    app.set("query parser", "simple");
    app.use("/api", createApiRbacMiddleware(() => currentUser, async (u, p, c, r, i, m) => {
      audits.push(buildAuditEntry(u, p, c, r, i, m));
    }));
    app.get("/api/local/contributions", (_req, res) => {
      res.json({ rows: [], hasNextPage: false });
    });

    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;

    const get = (path: string, headers: Record<string, string> = {}) =>
      new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request({ host: "127.0.0.1", port, path, method: "GET", headers }, res => {
          let data = "";
          res.on("data", chunk => { data += chunk; });
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
        });
        req.on("error", reject);
        req.end();
      });

    try {
      const upper = await get("/api/local/contributions?cnes=1111111&ine=0000000001&code=C4&month=2026-08&export=CSV");
      expect(upper.status).toBe(403);
      expect(audits.at(-1)).toMatchObject({
        actor: "recep-1",
        resource: "/local/contributions",
        cnes: "1111111",
        ine: "0000000001",
        export: "csv",
        result: "denied",
      });

      const arr = await get("/api/local/contributions?cnes=1111111&ine=0000000001&code=C4&month=2026-08&export=json&export=%20CSV%20");
      expect(arr.status).toBe(403);
      expect(audits.at(-1)).toMatchObject({
        actor: "recep-1",
        resource: "/local/contributions",
        export: "csv",
        result: "denied",
      });

      currentUser = enf;
      const allowed = await get("/api/local/contributions?cnes=1111111&ine=0000000001&code=C4&month=2026-08&export=CSV");
      expect(allowed.status).toBe(200);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("buildAuditEntry registra ine de 10 dígitos e export: csv sem PII", () => {
    const actor = makeUser({ id: "actor-uuid-123", role: "user" });
    const entry = buildAuditEntry(actor, "/local/contributions", "1111111", "allowed", "0000000001", { exportFormat: "csv" });
    expect(entry).toMatchObject({
      actor: "actor-uuid-123",
      role: "user",
      resource: "/local/contributions",
      cnes: "1111111",
      ine: "0000000001",
      export: "csv",
      result: "allowed",
    });
    expect(Object.keys(entry).sort()).toEqual(["actor", "at", "cnes", "export", "ine", "resource", "result", "role"]);

    const denied = buildAuditEntry(actor, "/local/contributions", "invalido", "denied", "ine-invalido", { exportFormat: "csv" });
    expect(denied.cnes).toBeNull();
    expect("ine" in denied).toBe(false);
    expect(denied.export).toBe("csv");
    expect(denied.result).toBe("denied");
  });

  it("csvCell neutraliza formula injection inclusive com newline, espaços iniciais e BOM", () => {
    expect(csvCell("=1+1")).toBe(`"'=1+1"`);
    expect(csvCell("+1+1")).toBe(`"'+1+1"`);
    expect(csvCell("-1+1")).toBe(`"'-1+1"`);
    expect(csvCell("@SUM(1,1)")).toBe(`"'@SUM(1,1)"`);
    expect(csvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(csvCell("\r=1+1")).toBe(`"'\r=1+1"`);
    expect(csvCell("\n=1+1")).toBe(`"'\n=1+1"`);
    expect(csvCell(" =1+1")).toBe(`"' =1+1"`);
    expect(csvCell("\uFEFF=1+1")).toBe(`"'\uFEFF=1+1"`);
    expect(csvCell('Ana "Maria"')).toBe(`"Ana ""Maria"""`);
    expect(csvCell(12.5)).toBe(`"12,5"`);
  });

  it("sinaliza eapAutoCredit pelo contrato item.eapAutoCredit e fallback eAP 76 sem afetar pendentes ou C7", () => {
    expect(isEapAutoCreditedPractice({ status: "met", eapAutoCredit: true }, { eapAutoCredit: true }, "76")).toBe(true);
    expect(isEapAutoCreditedPractice({ status: "met", eapAutoCredit: false }, { eapAutoCredit: true }, "76")).toBe(false);
    expect(isEapAutoCreditedPractice({ status: "pending", eapAutoCredit: true }, { eapAutoCredit: true }, "76")).toBe(false);
    expect(isEapAutoCreditedPractice({ status: "met" }, { eapAutoCredit: true }, "76")).toBe(true);
    expect(isEapAutoCreditedPractice({ status: "met" }, { eapAutoCredit: true }, "70")).toBe(false);
    expect(isEapAutoCreditedPractice({ status: "met" }, { eapAutoCredit: undefined }, "76")).toBe(false);
    expect(practiceDisplayText("met", true)).toBe("Crédito normativo eAP (sem visita)");
    expect(practiceDisplayText("met", false)).toBe("Em dia");
  });

  it("libera lista nominal apenas para READY em competência encerrada e calcula composição ponderada C7 (20/30/30/20)", () => {
    expect(canOpenNominalForResult("C4", { status: "READY" } as never, "2026-08", "2026-09")).toBe(true);
    expect(canOpenNominalForResult("C4", { status: "READY" } as never, "2026-09", "2026-09")).toBe(false);
    expect(canOpenNominalForResult("C4", { status: "MISSING_REQUIRED_CRITERIA" } as never, "2026-08", "2026-09")).toBe(false);
    expect(canOpenNominalForResult("C4", { status: "BLOCKED_BY_DATA_CONTRACT" } as never, "2026-08", "2026-09")).toBe(false);
    expect(canOpenNominalForResult("C4", { status: "API_UNAVAILABLE" } as never, "2026-08", "2026-09")).toBe(false);
    expect(canOpenNominalForResult("C4", { status: "NO_DATA" } as never, "2026-08", "2026-09")).toBe(false);

    const rows = buildC7CompositionRows({
      A: { status: "READY", localEvidence: { linkedPeople: 100, peopleWithEvidence: 50 } },
      B: { status: "READY", localEvidence: { linkedPeople: 20, peopleWithEvidence: 10 } },
      C: { status: "MISSING_REQUIRED_CRITERIA", localEvidence: { linkedPeople: 10, peopleWithEvidence: 5 } },
      D: { status: "NO_DATA" },
    });
    expect(rows.map(r => [r.id, r.weight, r.coveragePercent, r.weightedPoints])).toEqual([
      ["A", 20, 50, 10],
      ["B", 30, 50, 15],
      ["C", 30, 50, null],
      ["D", 20, null, null],
    ]);
  });
});
