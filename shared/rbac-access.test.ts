import { describe, expect, it } from "vitest";
import { feedbackReadIds, feedbackViews } from "./feedback-consultas";
import { DEFAULT_RBAC_MATRIX, RBAC_PROFILES, inferRegistrationRbacProfileId, type RbacProfileId } from "./rbac";
import { allowsScreen, apiRequirement, canOpenScreen, landingPath, satisfies, screenRule, type AccessSubject } from "./rbac-access";

const pecUser = (profile: RbacProfileId, generalIndicators = true): AccessSubject =>
  ({ role: "user", permissions: DEFAULT_RBAC_MATRIX[profile], pecIdentity: { assignments: [] }, generalIndicators });
const C = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
const B = ["B1", "B2", "B3", "B4", "B5", "B6"];
const CVAT = ["CVAT1", "CVAT2", "CVAT3", "CVAT4", "CVAT5", "CVAT6"];
type Call = [string, Record<string, unknown>?];

// Rotas de dados obrigatórias de cada tela (blocos opcionais, como o card de Qualidade do Dashboard, ficam de fora
// porque a interface só os pede com a permissão própria).
const screenCalls: Record<string, Call[]> = {
  "/": [["/local/indicators"], ["/local/gamification"]],
  "/indicador/C1": [["/local/indicators"]],
  "/indicadores-aps/esf-eap": [["/local/indicators", { code: C }]],
  "/indicadores-aps/emulti": [["/local/indicators", { code: ["M1", "M2"] }]],
  "/indicadores-aps/indicadores-esb": [["/local/indicators", { code: B }]],
  "/indicadores-aps/resultado-municipal": [["/local/reports/comparativo", { groupBy: "equipes", code: "C1" }]],
  "/vinculos": [["/local/indicators", { code: CVAT }], ["/local/territorial/siaps"], ["/local/reports/comparativo", { groupBy: "equipes", code: "CVAT1" }]],
  "/vigilancia/aedes": [["/local/vigilance"]],
  "/vigilancia/cardiovascular": [["/local/indicators", { code: ["C4", "C5"] }]],
  "/acs": [["/local/acs/overview"], ["/local/acs/timeline"], ["/local/acs/tasks"]],
  "/cidadaos-visitados": [["/local/workspaces/visits"], ["/local/workspaces/visits/detail"]],
  "/familias-visitadas": [["/local/workspaces/families"]],
  "/desempenho-por-microarea": [["/local/workspaces/visits"]],
  "/vinculo-acompanhamento/acompanhamento": [["/local/workspaces/follow-up"], ["/local/workspaces/follow-up/score"], ["/local/indicators", { code: ["CVAT4"] }]],
  "/relatorios/producao": [["/local/reports/producao"]],
  "/relatorios/bpa": [["/local/reports/bpa"]],
  "/relatorios/ras": [["/local/reports/ras"]],
  "/relatorios/imunizacao": [["/local/reports/imunizacao"]],
  "/relatorios/incidencia": [["/local/reports/incidencia"]],
  "/qualidade": [["/local/quality"]],
  "/saude-mulher": [["/local/womens-health"]],
  "/territorio": [["/local/territory"]],
  "/saude-bucal/ceo": [["/local/saude-bucal/ceo/unidades"], ["/local/saude-bucal/ceo"]],
  "/upa/atendimentos-classificacao": [["/local/upa/unidades"], ["/local/upa/classificacao"]],
  "/vinculo-acompanhamento/avaliacao-atendimento": [["/local/territorial/avaliacoes"]],
  "/indicadores-aps/divergencia-dados-indicadores": [["/local/indicadores/divergencias"]],
  ...Object.fromEntries(feedbackReadIds.map(view => [feedbackViews[view].path, [[`/local/feedback/${view}`]] as Call[]])),
};

describe("Contrato tela × rota de dados", () => {
  it("toda tela que um perfil padrão abre tem as rotas dela liberadas no servidor", () => {
    for (const profile of RBAC_PROFILES) {
      const subject = pecUser(profile.id);
      for (const [screen, calls] of Object.entries(screenCalls)) {
        if (!allowsScreen(subject, screenRule(screen))) continue;
        for (const [path, query] of calls) {
          expect(satisfies(subject.permissions, apiRequirement(path, query ?? {})), `${profile.id} ${screen} → ${path}`).toBe(true);
        }
      }
    }
  });

  it("as rotas nominais aceitam só a permissão da própria tela", () => {
    expect(apiRequirement("/local/roster")).toEqual([["page:lista-nominal"]]);
    expect(apiRequirement("/local/contributions")).toEqual([["page:lista-nominal"]]);
    expect(apiRequirement("/local/contributions/detail")).toEqual([["page:lista-nominal"]]);
    expect(apiRequirement("/local/workspaces/visits/detail")).toEqual([["page:cidadaos-visitados"]]);
    expect(apiRequirement("/local/acs/timeline")).toEqual([["page:eventos-visita"]]);
  });

  it("indicadores por código e relatórios por tipo, com exportação exigindo a permissão própria", () => {
    expect(satisfies(DEFAULT_RBAC_MATRIX.coord_vigilancia, apiRequirement("/local/indicators", { code: ["C4", "C5"] }))).toBe(true);
    expect(satisfies(DEFAULT_RBAC_MATRIX.coord_vigilancia, apiRequirement("/local/indicators"))).toBe(false);
    expect(satisfies(DEFAULT_RBAC_MATRIX.coord_vigilancia, apiRequirement("/local/indicators", { code: ["C4", "C1"] }))).toBe(false);
    expect(satisfies(DEFAULT_RBAC_MATRIX.vacinador, apiRequirement("/local/reports/imunizacao"))).toBe(true);
    expect(satisfies(DEFAULT_RBAC_MATRIX.enfermeiro, apiRequirement("/local/reports/bpa"))).toBe(false);
    expect(satisfies(DEFAULT_RBAC_MATRIX.tsb_asb, apiRequirement("/local/reports/producao.csv"))).toBe(false);
    expect(satisfies(DEFAULT_RBAC_MATRIX.odontologo, apiRequirement("/local/reports/producao.csv"))).toBe(true);
    expect(satisfies(DEFAULT_RBAC_MATRIX.farmacia_outros, apiRequirement("/local/reports/personalizados", { source: "bpa" }))).toBe(false);
  });
});

describe("Telas e destino após o login", () => {
  it("leva cada perfil padrão a uma tela que ele pode abrir", () => {
    expect(landingPath({ role: "admin" })).toBe("/");
    expect(landingPath(pecUser("enfermeiro"))).toBe("/");
    expect(landingPath(pecUser("acs"))).toBe("/acs");
    expect(landingPath(pecUser("ace"))).toBe("/cidadaos-visitados");
    expect(landingPath(pecUser("vacinador"))).toBe("/imunizacao/dose-imunizante");
    expect(landingPath(pecUser("farmacia_outros"))).toBe("/relatorios/producao");
    expect(landingPath(pecUser("recepcionista", false))).toBe("/qualidade");
    for (const profile of RBAC_PROFILES) {
      const subject = pecUser(profile.id);
      expect(canOpenScreen(subject, landingPath(subject)) || landingPath(subject) === "/feedback", profile.id).toBe(true);
    }
  });

  it("aplica as barreiras do servidor que não são de perfil", () => {
    const local: AccessSubject = { role: "user", permissions: DEFAULT_RBAC_MATRIX.enfermeiro, pecIdentity: null };
    expect(canOpenScreen(local, "/vinculo-acompanhamento/agendamentos")).toBe(false);
    expect(canOpenScreen(local, "/vinculo-acompanhamento/acompanhamento")).toBe(false);
    expect(canOpenScreen(local, "/acs")).toBe(true);
    expect(landingPath(local)).toBe("/acs");
    expect(canOpenScreen(pecUser("enfermeiro", false), "/")).toBe(false);
    expect(canOpenScreen(pecUser("secretario"), "/administracao/importar-dados")).toBe(false);
    expect(canOpenScreen(pecUser("gerente_coordenador"), "/administracao/escolas")).toBe(false);
    expect(canOpenScreen(pecUser("gerente_coordenador"), "/administracao/gerenciar-usuarios")).toBe(true);
    expect(canOpenScreen(pecUser("aux_tec_enfermagem"), "/desempenho-por-microarea")).toBe(false);
    expect(canOpenScreen(pecUser("acs"), "/vigilancia/aedes")).toBe(true);
    expect(canOpenScreen(pecUser("acs"), "/vigilancia/cardiovascular")).toBe(false);
  });
});

describe("Perfil proposto no autocadastro", () => {
  it("reconhece as profissões comuns e deixa para a gestão os perfis administrativos e as desconhecidas", () => {
    expect(inferRegistrationRbacProfileId("Enfermeira", ["Enfermeiro"])).toBe("enfermeiro");
    expect(inferRegistrationRbacProfileId("Agente comunitário de saúde", ["ACS"])).toBe("acs");
    expect(inferRegistrationRbacProfileId("Técnico em saúde bucal", ["Técnico"])).toBe("tsb_asb");
    expect(inferRegistrationRbacProfileId("Cirurgião-dentista", ["Cirurgião-dentista"])).toBe("odontologo");
    expect(inferRegistrationRbacProfileId("Fisioterapeuta", ["Profissional"])).toBe("emulti");
    expect(inferRegistrationRbacProfileId("Enfermeiro", ["Coordenador da UBS"])).toBeNull();
    expect(inferRegistrationRbacProfileId("Profissional", ["Administrador municipal"])).toBeNull();
    expect(inferRegistrationRbacProfileId("Gestor municipal", [])).toBeNull();
    expect(inferRegistrationRbacProfileId("Motorista", ["Profissional"])).toBeNull();
  });
});
