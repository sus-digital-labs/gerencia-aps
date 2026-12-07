// Fonte única do acesso por perfil RBAC: o que cada tela exige para aparecer e abrir, o que cada rota de dados
// exige no servidor e para onde a pessoa vai depois do login. Princípio: o servidor é a barreira; a interface só
// mostra uma tela a quem tem a permissão que libera os dados dela, e uma rota de dados aceita qualquer permissão
// de uma tela que legitimamente a usa. A união nunca abre dado nominal a quem não o tinha: rotas nominais aceitam
// só a permissão da própria tela. O recurso de lotação do PEC continua sendo conferido depois, no servidor.
import { feedbackViews, type FeedbackReadId } from "./feedback-consultas";
import { pagePermissionByPath } from "./rbac";

/** Exigência em grupos: todos os grupos precisam ser atendidos, e cada grupo por qualquer uma das permissões. */
export type Requirement = readonly (readonly string[])[];
export type ScreenRule = {
  require?: Requirement;
  /** Só o superadmin: o servidor recusa essas leituras ou escritas a qualquer outra conta. */
  superadminOnly?: boolean;
  /** Contas locais sem vínculo PEC são recusadas pelo servidor (leituras clínicas e acompanhamento). */
  requiresPec?: boolean;
  /** Para contas do PEC, o servidor exige um recurso de Relatórios na lotação (generalIndicators). */
  requiresGeneralIndicators?: boolean;
};
export type AccessSubject = {
  role?: string | null;
  permissions?: readonly string[] | null;
  pecIdentity?: unknown;
  generalIndicators?: boolean | null;
};

const any = (...keys: string[]): Requirement => [keys];

export function satisfies(permissions: readonly string[] | null | undefined, requirement: Requirement | null | undefined) {
  if (!requirement) return true;
  const owned = new Set(permissions ?? []);
  return requirement.every(group => group.some(key => owned.has(key)));
}

export function allowsScreen(subject: AccessSubject | null | undefined, rule: ScreenRule | null | undefined) {
  if (!subject) return false;
  if (subject.role === "admin") return true;
  if (!rule) return true;
  if (rule.superadminOnly) return false;
  if (rule.requiresPec && !subject.pecIdentity) return false;
  if (rule.requiresGeneralIndicators && subject.pecIdentity && !subject.generalIndicators) return false;
  return satisfies(subject.permissions, rule.require);
}

/* ---------- Indicadores e relatórios: permissões por código e por tipo ---------- */

/** Telas que pedem um indicador: o painel geral, a modalidade da equipe, o resultado municipal e as telas de vínculo. */
export function indicatorCodeAnyOf(code: string): string[] {
  if (/^C[1-7]$/.test(code)) {
    return ["module:indicadores-aps", "page:esf-eap", "page:resultado-indicadores", ...(code === "C4" || code === "C5" ? ["module:risco-cardiovascular"] : [])];
  }
  if (/^M[12]$/.test(code)) return ["module:indicadores-aps", "page:emulti", "page:resultado-indicadores"];
  if (/^B[1-6]$/.test(code)) return ["module:indicadores-aps", "page:esb", "page:saude-bucal-esb", "page:resultado-indicadores"];
  if (/^CVAT[1-6]$/.test(code)) return ["module:indicadores-aps", "page:vinculo-resultado", ...(code === "CVAT4" ? ["page:acompanhamento"] : [])];
  return ["module:indicadores-aps"];
}

const listOf = (value: unknown) => (Array.isArray(value) ? value : value === undefined ? [] : [value]).map(String);

/** Sem código, o painel traz todos os indicadores e exige o módulo; com códigos, cada um precisa estar coberto. */
export function indicatorRequirement(codes: readonly string[]): Requirement {
  return codes.length ? codes.map(indicatorCodeAnyOf) : any("module:indicadores-aps");
}

export const reportKinds = ["producao", "bpa", "ras", "imunizacao", "comparativo", "incidencia", "personalizados"] as const;
export type ReportKindKey = typeof reportKinds[number];
const reportScreen: Record<ReportKindKey, string[]> = {
  producao: ["module:producao", "page:producao-odontologica"],
  bpa: ["page:bpa", "page:upa-bpa"],
  ras: ["page:raas", "page:caps-raas"],
  imunizacao: ["page:producao-imunizacao"],
  comparativo: ["module:producao", "page:resultado-indicadores", "page:vinculo-resultado"],
  incidencia: ["module:producao"],
  personalizados: ["module:producao"],
};
/** Permissões que mostram a aba ou a tela do relatório na interface. */
export function reportScreenAnyOf(kind: ReportKindKey) { return reportScreen[kind]; }

/** Exigência da rota /local/reports/<tipo>, conforme os parâmetros que de fato definem os dados. */
export function reportRequirement(kind: ReportKindKey, query: Record<string, unknown> = {}, csv = false): Requirement {
  const groupBy = query.groupBy === undefined ? undefined : String(query.groupBy);
  let requirement: Requirement;
  if (kind === "comparativo") {
    // Comparar indicadores entre equipes ou competências exige a permissão do indicador, como /local/indicators.
    requirement = groupBy === undefined || groupBy === "microarea"
      ? any("module:producao")
      : indicatorRequirement([String(query.code ?? "C1")]);
  } else if (kind === "personalizados") {
    const source = String(query.source ?? "producao");
    const extra: Requirement = source === "bpa" ? any(...reportScreen.bpa)
      : source === "ras" ? any(...reportScreen.ras)
        : source === "imunizacao" ? any(...reportScreen.imunizacao)
          : source === "indicadores" ? indicatorRequirement([String(query.code ?? "C1")]) : [];
    requirement = [["module:producao"], ...extra];
  } else {
    requirement = any(...reportScreen[kind]);
  }
  return csv ? [...requirement, ["feature:reports-export"]] : requirement;
}

/* ---------- Rotas de dados da API ---------- */

const workspacePermissions: Record<string, string> = {
  visits: "page:cidadaos-visitados", families: "page:familias-visitadas", "follow-up": "page:acompanhamento",
};

/**
 * Exigência RBAC de uma rota /api (caminho já canônico, sem o prefixo /api). null quando a rota não tem
 * permissão de página: perfil, diretório, autenticação, Deda (com regras próprias) e rotas só do superadmin.
 */
export function apiRequirement(path: string, query: Record<string, unknown> = {}): Requirement | null {
  if (path === "/local/saude-bucal/ceo" || path.startsWith("/local/saude-bucal/ceo/")) return any("page:ceo");
  if (path === "/local/indicadores/divergencias") return any("page:divergencia-indicadores");
  if (path === "/local/territorial/avaliacoes") return any("page:avaliacao-atendimento");
  if (path === "/local/upa/classificacao" || path === "/local/upa/unidades") return any("page:upa-classificacao");
  if (path === "/local/indicators" || path === "/local/financial-summary") return indicatorRequirement(listOf(query.code));
  if (path === "/local/roster" || path === "/local/contributions" || path === "/local/contributions/detail") return any("page:lista-nominal");
  if (path === "/local/quality" || path === "/local/quality-list") return any("page:qualidade-dados");
  if (path === "/local/territory") return any("page:territorio-familias");
  if (path === "/local/vigilance") return any("module:aedes-aegypti");
  if (path === "/local/womens-health") return any("page:esf-eap");
  if (path === "/local/gamification") return any("module:indicadores-aps");
  if (path === "/local/territorial/siaps") return any("module:indicadores-aps", "page:vinculo-resultado");
  if (path.startsWith("/local/acs/")) return any("page:eventos-visita");
  const report = path.match(/^\/local\/reports\/([a-z]+)(\.csv)?$/);
  if (report && (reportKinds as readonly string[]).includes(report[1])) return reportRequirement(report[1] as ReportKindKey, query, Boolean(report[2]));
  if (path.startsWith("/local/reports/")) return any("module:producao");
  if (path === "/local/feedback-admin/audit") return any("admin:audit");
  if (path === "/local/feedback-admin/permissions") return any("admin:permissions");
  if (path === "/local/feedback-admin/sync" || path === "/local/feedback-admin/alerts" || path === "/local/feedback-admin/external-systems") return any("admin:sync");
  const workspace = path.match(/^\/local\/workspaces\/(visits|families|follow-up)(?:\/|$)/)?.[1];
  if (workspace) return any(workspacePermissions[workspace]);
  if (path === "/local/deda" || path.startsWith("/local/deda/")) return any("feature:deda");
  const view = path.match(/^\/local\/feedback\/([a-z0-9-]+)$/)?.[1];
  if (view && Object.hasOwn(feedbackViews, view)) {
    const key = pagePermissionByPath[feedbackViews[view as FeedbackReadId].path];
    return key ? any(key) : null;
  }
  return null;
}

/* ---------- Telas ---------- */

/** Consultas do Feedback recusadas pelo servidor a contas locais sem PEC (clinicalReads em feedback-queries.ts). */
export const pecOnlyFeedbackViews: readonly FeedbackReadId[] = ["agenda", "atendimentos-pessoa", "condicoes", "cadastro-individual", "tria",
  "aedes", "cardiovascular", "dose-imunizante", "campanha-gripe", "pbf-criancas-mulheres", "pbf-gestantes"];
/** Consultas administrativas que o servidor só entrega ao superadmin (administrativeReads em feedback-queries.ts). */
export const superadminFeedbackViews: readonly FeedbackReadId[] = ["estabelecimentos", "microareas-distritos", "lotacoes", "escolas"];
const superadminPaths = new Set(["/administracao/importar-dados", "/administracao/estabelecimentos-equipes-servicos",
  "/administracao/profissionais-lotacoes", "/administracao/escolas", "/administracao/microareas-distritos",
  "/administracao/atencao", "/administracao/brasao", "/administracao/sistemas-externos", "/territorio/malha"]);
const feedbackViewByPath = new Map(Object.entries(feedbackViews).map(([id, view]) => [view.path, id as FeedbackReadId]));

const reportAliases: Record<string, ReportKindKey> = {
  production: "producao", immunization: "imunizacao", comparison: "comparativo", incidence: "incidencia",
  custom: "personalizados", customizados: "personalizados", customreports: "personalizados",
};
export function reportKindFromSegment(segment?: string): ReportKindKey | undefined {
  if (!segment) return "producao";
  const key = segment.toLowerCase();
  return (reportKinds as readonly string[]).includes(key) ? key as ReportKindKey : reportAliases[key];
}

const indicatorsScreen: ScreenRule = { require: any("module:indicadores-aps"), requiresGeneralIndicators: true };

/** Regra da tela no caminho dado (sem query). null: tela livre para qualquer sessão (Feedback, Equipes, Meu perfil). */
export function screenRule(pathname: string): ScreenRule | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/" || path === "/dashboard") return indicatorsScreen;
  if (superadminPaths.has(path)) return { superadminOnly: true };
  const view = feedbackViewByPath.get(path);
  if (view) {
    if (superadminFeedbackViews.includes(view)) return { superadminOnly: true };
    const key = pagePermissionByPath[path];
    return { ...(key ? { require: any(key) } : {}), ...(pecOnlyFeedbackViews.includes(view) ? { requiresPec: true } : {}) };
  }
  if (path === "/indicadores-aps/esf-eap") return { require: any("page:esf-eap"), requiresGeneralIndicators: true };
  if (path === "/indicadores-aps/emulti") return { require: any("page:emulti"), requiresGeneralIndicators: true };
  if (path === "/indicadores-aps/indicadores-esb") return { require: any("page:esb", "page:saude-bucal-esb"), requiresGeneralIndicators: true };
  if (path === "/saude-bucal/gestantes") return { require: any("page:esf-eap", "page:saude-bucal-esb"), requiresGeneralIndicators: true };
  if (path === "/indicadores-aps/resumo-financeiro") return { require: any("page:resultado-indicadores", "module:indicadores-aps"), requiresGeneralIndicators: true };
  if (path === "/indicadores-aps/resultado-municipal") return { require: any("page:resultado-indicadores"), requiresGeneralIndicators: true };
  if (path === "/vinculo-acompanhamento/resultado" || path === "/vinculos" || path === "/cvat") {
    return { require: any("page:vinculo-resultado"), requiresGeneralIndicators: true };
  }
  if (path === "/vinculo-acompanhamento/acompanhamento") return { require: any("page:acompanhamento"), requiresPec: true };
  if (path === "/desempenho-por-microarea") return { require: [["page:desempenho-microarea"], ["page:cidadaos-visitados"]] };
  if (path === "/indicador" || path.startsWith("/indicador/") || path.startsWith("/indicator/")) return indicatorsScreen;
  if (path === "/acs/agenda") return { require: any("page:eventos-visita"), requiresPec: true };
  if (path === "/acs" || path.startsWith("/acs/")) return { require: any("page:eventos-visita") };
  const report = path.match(/^\/(?:relatorios|reports)(?:\/([^/]+))?$/);
  if (report) {
    if (!report[1]) return { require: any(...new Set(reportKinds.flatMap(kind => reportScreen[kind]))) };
    const kind = reportKindFromSegment(report[1]);
    return kind ? { require: any(...reportScreen[kind]) } : null;
  }
  if (path === "/territorio/malha-publicada") return { require: any("page:territorio-familias"), requiresPec: true };
  if (path === "/territorio" || path.startsWith("/territorio/") || path === "/territory-mapping" || path === "/territory-remapping") {
    return { require: any("page:territorio-familias") };
  }
  if (path === "/vigilancia" || path === "/vigilancia/aedes") return { require: any("module:aedes-aegypti") };
  if (path === "/vigilancia/cardiovascular") return { require: any("module:risco-cardiovascular"), requiresGeneralIndicators: true };
  if (path === "/saude-mulher") return { require: any("page:esf-eap") };
  if (path === "/qualidade" || path === "/data-quality") return { require: any("page:qualidade-dados") };
  if (["/gamificacao", "/gamification", "/insights", "/health-insights"].includes(path)) return indicatorsScreen;
  const key = pagePermissionByPath[path];
  return key ? { require: any(key) } : null;
}

export function canOpenScreen(subject: AccessSubject | null | undefined, href: string) {
  const path = href.split(/[?#]/)[0] || "/";
  return allowsScreen(subject, screenRule(path));
}

/** Primeira tela útil para o perfil, na ordem em que o trabalho costuma começar. */
export function landingPath(subject: AccessSubject | null | undefined): string {
  if (!subject) return "/login";
  if (subject.role === "admin") return "/";
  const candidates = subject.pecIdentity
    ? ["/", "/acs", "/cidadaos-visitados", "/imunizacao/dose-imunizante", "/relatorios/producao", "/qualidade"]
    : ["/acs", "/", "/cidadaos-visitados", "/relatorios/producao", "/qualidade"];
  return candidates.find(path => canOpenScreen(subject, path)) ?? "/feedback";
}
