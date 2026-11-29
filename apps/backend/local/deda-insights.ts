import { INDICATOR_NAMES, type IndicatorCode } from "@shared/aps-indicators";
import { currentApsCompetence, shiftApsCompetence } from "@shared/aps-competence";
import { reportRequirement, satisfies, type ReportKindKey } from "@shared/rbac-access";
import { authorizeResourceScope, unitsForResource } from "./access";
import { readCvatComplements } from "./analytics/cvat-complements";
import { loadPecFreshness, type PecFreshness } from "./freshness";
import { loadIndicators } from "./indicators";
import { queryPEC } from "./pec-db";
import { listPecTeams } from "./pec-directory";
import type { LocalPrincipal } from "./users";

/**
 * Respostas da Deda a partir dos dados do PEC e dos links montados pelo servidor. O modelo de linguagem nunca gera
 * endereço: o link sai daqui, só para telas e unidades que a pessoa pode abrir, e só com parâmetros conhecidos.
 * Métricas saem sempre agregadas (numerador, denominador e percentual de um recorte), nunca como lista de pessoas.
 */
export type DedaLink = { label: string; href: string };
export type StructuredAnswer = { content: string; links: DedaLink[] };
export type ScreenParams = { cnes?: string; ine?: string; competencia?: string };

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const dateBr = (iso: string | null) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—";
const todayAtPec = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());
const daysSince = (iso: string, today = todayAtPec()) => Math.max(0, Math.floor((Date.parse(today) - Date.parse(iso.slice(0, 10))) / 86_400_000));
const percentBr = (value: number) => `${value.toFixed(1).replace(".", ",")}%`;

/** Só parâmetros de tela conhecidos e bem formados; o resto da query da página é ignorado. */
export function screenParams(search: string | undefined): ScreenParams {
  const query = new URLSearchParams((search ?? "").replace(/^\?/, "").slice(0, 300));
  const cnes = query.get("cnes") ?? "";
  const ine = query.get("ine") ?? "";
  const competencia = query.get("competencia") ?? query.get("month") ?? "";
  return {
    ...(/^\d{7}$/.test(cnes) ? { cnes } : {}),
    ...(/^\d{10}$/.test(ine) ? { ine } : {}),
    ...(/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia) ? { competencia } : {}),
  };
}

/* ---------- Intenções ---------- */

// "Por que ... atenção" só conta com visita ou ACS na frase: "atenção" também é situação de indicador.
const visitQuestion = /(ultima visita|ultimas visitas|\bsem (realizar |fazer |registrar )?(uma |nenhuma )?visitas?\b|sem visitar|visitas? atrasad|nao visit|(por que|porque|pq)\b.*(alerta|atencao|aviso).*\b(visitas?|acs)\b|(por que|porque|pq)\b.*\b(visitas?|acs)\b.*(alerta|atencao|aviso)|(alerta|atencao|aviso)\b.*\b(visitas?|acs)\b|\b(visitas?|acs)\b.*(alerta|atencao|aviso))/;
const reportQuestion = /(relatorio|onde (eu )?(vejo|encontro|consulto|acho|identifico)|em qual (pagina|tela)|qual (pagina|tela)|como (eu )?(gero|gerar|vejo|ver|consulto|consultar|tiro|tirar|identifico|identificar)|numero de|quantidade de|quant[oa]s)/;

type ReportIntent = { kind: ReportKindKey; label: string; screen: string; params: Record<string, string>; note?: string };

/** Qual relatório responde a pergunta; null quando nenhum tema conhecido aparece. */
export function reportIntent(question: string): ReportIntent | null {
  const text = normalize(question);
  if (!reportQuestion.test(text)) return null;
  // Termos inteiros: "atendidos" ou "pedidos" não são "idosos", e "consultar" não é "consulta".
  const age = /\b(infantil|infantis|criancas?|pediatr\w*|bebes?)\b/.test(text) ? "crianca"
    : /\badolescen\w*/.test(text) ? "adolescente" : /\b(idos[oa]s?|terceira idade)\b/.test(text) ? "idoso" : null;
  if (/(vacin|imuniz|dose)/.test(text)) return { kind: "imunizacao", label: "Relatórios › Imunização", screen: "Imunização", params: { groupBy: "dose" } };
  if (/\bbpa\b/.test(text)) return { kind: "bpa", label: "Relatórios › BPA", screen: "BPA", params: {} };
  if (/\bras\b|raas/.test(text)) return { kind: "ras", label: "Relatórios › RAS", screen: "RAS", params: {} };
  if (/(incidencia|diagnostic|cid\b|ciap)/.test(text)) return { kind: "incidencia", label: "Relatórios › Incidência", screen: "Incidência", params: { source: "cid" } };
  if (/\b(atendiment\w*|consultas?|producao|procediment\w*)\b/.test(text)) {
    return {
      kind: "producao", label: "Relatórios › Produção", screen: "Produção",
      params: { groupBy: "cbo", ...(age ? { faixaEtaria: age } : {}) },
      note: age
        ? "A faixa etária usa a idade na data do atendimento e vale para atendimentos individuais e odontológicos."
        : "A seção Atendimentos individuais traz o número de atendimentos; o agrupamento por ocupação (CBO) separa por categoria profissional.",
    };
  }
  return null;
}

export function isVisitQuestion(question: string) {
  return visitQuestion.test(normalize(question));
}

/* ---------- Operações tipadas ---------- */

/**
 * Operações que a Deda reconhece sem modelo: orientação (texto livre), métricas agregadas de um indicador,
 * pedido de relatório de tipo conhecido, estado dos relatórios e a orientação de agendamento. Cada uma tem
 * parâmetros fechados (código de indicador, tipo de relatório, recorte da sessão) e nunca recebe texto livre
 * do usuário: o texto só serve para escolher a operação, e o que sai para o modelo é a pergunta canônica.
 */
export type DedaOperation =
  | { kind: "guidance"; topic: "schedule" }
  | { kind: "metrics"; code: IndicatorCode }
  | { kind: "report"; intent: ReportIntent }
  | { kind: "reportState" }
  | { kind: "none" };

const indicatorCode = /\b(cvat[1-6]|c[1-7]|b[1-6]|m[12])\b/i;
const metricQuestion = /(indicador|metrica|resultado|desempenho|cobertura|como esta|como estao|numeros? d[aeo]s?)/;
const reportStateQuestion = /(relatorio|relatorios).*(pronto|status|andamento|disponivel|baixar|download)|(status|andamento).*(do|de|dos|das) relatorios?/;
const scheduleIntent = /(?:agend|automat|recorr|repeti|semanal|diari|toda semana|todo dia|todo mes).*(?:relat|csv)|(?:relat|csv).*(?:agend|automat|recorr|repeti|semanal|diari|toda semana|todo dia|todo mes)/;

export function operationFor(question: string): DedaOperation {
  const text = normalize(question);
  if (scheduleIntent.test(text)) return { kind: "guidance", topic: "schedule" };
  if (reportStateQuestion.test(text)) return { kind: "reportState" };
  const code = text.match(indicatorCode)?.[1]?.toUpperCase();
  // Código sozinho ("E o C5?") também é operação de métrica: a intenção é explícita pelo próprio código.
  if (code && (metricQuestion.test(text) || text.length <= 24)) return { kind: "metrics", code: code as IndicatorCode };
  const intent = reportIntent(question);
  return intent ? { kind: "report", intent } : { kind: "none" };
}

/* ---------- Escopo ---------- */

/** Unidade do recorte: a da tela, se a pessoa pode usá-la no recurso; senão a primeira autorizada. */
async function resolveUnit(user: LocalPrincipal, resource: string, params: ScreenParams) {
  const teams = await listPecTeams();
  const active = new Set(teams.map(team => team.cnes));
  const allowed = user.role === "admin" ? [...active] : unitsForResource(user, resource).filter(cnes => active.has(cnes));
  if (!allowed.length) return null;
  const cnes = params.cnes && allowed.includes(params.cnes) ? params.cnes : allowed[0];
  // Política de escopo existente: valida cnes e ine juntos contra as lotações da sessão para o recurso.
  // Omitir ine nunca amplia silenciosamente uma sessão restrita para toda a unidade: quando o escopo
  // é ambíguo (várias equipes autorizadas) a política recusa, em vez de expor todos os times.
  const scope = authorizeResourceScope(user, resource, { cnes, ine: params.ine ?? null });
  if (!scope.allowed) return null;
  const ine = scope.ine;
  const unitName = teams.find(team => team.cnes === cnes)?.unitName ?? `CNES ${cnes}`;
  const teamName = ine ? teams.find(team => team.cnes === cnes && team.ine === ine)?.name : undefined;
  return { cnes, ine, unitName, teamName };
}

/** Competência com dados: a da tela; senão a última processada (quando o processamento atrasa); senão a anterior. */
function reportMonth(params: ScreenParams, freshness: PecFreshness | null) {
  const current = currentApsCompetence();
  if (params.competencia && params.competencia <= current) return params.competencia;
  const processed = freshness?.factsThrough?.slice(0, 7);
  return processed && processed < current ? processed : shiftApsCompetence(current, -1);
}

function freshnessNote(freshness: PecFreshness | null) {
  if (!freshness?.factsThrough) return "";
  return freshness.stale
    ? ` Os números vêm do processamento do PEC, que vai até ${dateBr(freshness.factsThrough)}; registros posteriores ainda não aparecem.`
    : ` Dados processados até ${dateBr(freshness.factsThrough)}.`;
}

/* ---------- Respostas ---------- */

export async function reportAnswer(user: LocalPrincipal, intent: ReportIntent, params: ScreenParams): Promise<StructuredAnswer> {
  const unit = await resolveUnit(user, `/local/reports/${intent.kind}`, params);
  const freshness = await loadPecFreshness().catch(() => null);
  const allowed = user.role === "admin" || satisfies(user.permissions, reportRequirement(intent.kind, intent.params));
  if (!unit || !allowed) {
    return { content: `Esse dado fica em ${intent.label}, mas o seu perfil não tem acesso a esse relatório em nenhuma unidade. Se precisar dele, peça à gestão para revisar suas permissões.`, links: [] };
  }
  const month = reportMonth(params, freshness);
  const query = new URLSearchParams({ cnes: unit.cnes, ...(unit.ine ? { ine: unit.ine } : {}), competencia: month, ...intent.params });
  const href = `/relatorios/${intent.kind}?${query}`;
  const scope = `${unit.unitName}${unit.teamName ? `, equipe ${unit.teamName}` : ""}`;
  const content = `Você encontra isso em ${intent.label}. Montei o relatório para ${scope}, competência ${month.slice(5)}/${month.slice(0, 4)}: ao abrir o link, a lista já aparece abaixo dos filtros.${intent.note ? ` ${intent.note}` : ""}${freshnessNote(freshness)} Você pode mudar a unidade, a equipe ou a competência na própria tela.`;
  return { content, links: [{ label: `Abrir ${intent.label}`, href }] };
}

/* ---------- Métricas agregadas ---------- */

/** Recortes menores que isso não mostram percentual: a política documentada é suprimir o número. */
export const MIN_AGGREGATE_DENOMINATOR = 5;

export type MetricStatus =
  | "READY" | "NO_DATA" | "SOURCE_PENDING" | "API_UNAVAILABLE"
  | "MISSING_REQUIRED_CRITERIA" | "SUPPRESSED" | "UNAVAILABLE";

/**
 * Contrato de métrica: só código, período, recorte e números agregados. Não há identificador, nome, lista de
 * pessoas, evento clínico nem texto livre — a projeção é feita campo a campo, nunca copiando o objeto da fonte.
 * Zero no numerador com denominador elegível é READY (0%); ausência de fonte é NO_DATA/API_UNAVAILABLE e
 * recorte pequeno é SUPPRESSED, sem números. As três coisas nunca viram o mesmo texto.
 */
export type AggregateMetric = {
  code: string; name: string; month: string;
  scope: { cnes: string; ine: string | null };
  total: number | null; numerator: number | null; denominator: number | null; percent: number | null;
  target: null; status: MetricStatus; reason: string | null;
  source: { name: "PEC"; through: string | null; quality: string };
};

const count = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
/** C4–C6 publicam numerador e denominador em pontos (pessoa × 100 boas práticas); os demais, em pessoas. */
const POINTS_PER_PERSON = new Set(["C4", "C5", "C6"]);
const peopleIn = (code: string, denominator: number) => POINTS_PER_PERSON.has(code) ? Math.round(denominator / 100) : denominator;

export function metricContract(row: unknown, meta: { code: string; name: string; month: string; cnes: string; ine?: string | null; through?: string | null; quality?: string }): AggregateMetric {
  const value = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
  const status = typeof value.status === "string" ? value.status : "UNAVAILABLE";
  const numerator = count(value.numerator);
  const denominator = count(value.denominator);
  const percent = count(value.value);
  const base = {
    code: meta.code, name: meta.name, month: meta.month, scope: { cnes: meta.cnes, ine: meta.ine ?? null },
    source: { name: "PEC" as const, through: meta.through ?? null, quality: meta.quality ?? "NOT_RECONCILED" },
  };
  const reason = typeof value.reason === "string" ? value.reason.slice(0, 200) : null;
  if (status === "READY") {
    if (denominator === null || denominator <= 0) {
      return { ...base, total: null, numerator: null, denominator, percent: null, target: null, status: "NO_DATA", reason: "Sem denominador elegível no recorte." };
    }
    const people = peopleIn(meta.code, denominator);
    if (people < MIN_AGGREGATE_DENOMINATOR) {
      return { ...base, total: null, numerator: null, denominator: null, percent: null, target: null, status: "SUPPRESSED",
        reason: `Recorte com menos de ${MIN_AGGREGATE_DENOMINATOR} pessoas no denominador; percentual suprimido.` };
    }
    return { ...base, total: people, numerator, denominator, percent, target: null, status: "READY", reason: null };
  }
  if (status === "NO_DATA" || status === "SOURCE_PENDING" || status === "API_UNAVAILABLE" || status === "MISSING_REQUIRED_CRITERIA") {
    return { ...base, total: null, numerator: null, denominator: null, percent: null, target: null, status, reason };
  }
  return { ...base, total: null, numerator: null, denominator: null, percent: null, target: null, status: "UNAVAILABLE", reason };
}

export function metricText(metric: AggregateMetric, scope: string) {
  const month = `${metric.month.slice(5)}/${metric.month.slice(0, 4)}`;
  const through = metric.source.through ? ` Processamento do PEC até ${dateBr(metric.source.through)}.` : "";
  const tail = " É uma métrica agregada; a lista de pessoas fica na tela do indicador, para quem tem permissão.";
  const head = `${metric.code} — ${metric.name} em ${scope}, competência ${month}: `;
  if (metric.status === "READY") {
    // A unidade muda por indicador: C4–C6 publicam pontos (pessoa × 100), C7 publica pesos, C2/C3 pontos por pessoa.
    const percent = percentBr(metric.percent ?? 0);
    if (POINTS_PER_PERSON.has(metric.code)) {
      return `${head}${metric.numerator} de ${metric.denominator} pontos de boas práticas (${percent}), o equivalente a ${metric.total} pessoas elegíveis no recorte.${through}${tail}`;
    }
    if (metric.code === "C7") {
      return `${head}${metric.numerator} pontos ponderados de ${metric.denominator} possíveis (pesos das práticas A 20, B 30, C 30, D 20) — ${percent}.${through}${tail}`;
    }
    if (metric.code === "C2" || metric.code === "C3") {
      return `${head}${metric.numerator} pontos somados em ${metric.total} pessoas elegíveis (${percent}).${through}${tail}`;
    }
    return `${head}${metric.numerator} de ${metric.denominator} no recorte (${percent}).${through}${tail}`;
  }
  if (metric.status === "SUPPRESSED") {
    return `${head}o recorte tem menos de ${MIN_AGGREGATE_DENOMINATOR} pessoas no denominador, então não mostro o percentual nem os números para não individualizar ninguém. Amplie o recorte (a unidade em vez da equipe) ou abra o indicador na tela.`;
  }
  if (metric.status === "NO_DATA") {
    return `${head}não há denominador elegível neste recorte. Isso é ausência de registro elegível, não um resultado zero.${through}`;
  }
  if (metric.status === "API_UNAVAILABLE") {
    return `${metric.code} — ${metric.name}: a consulta dessa fonte do PEC está indisponível agora. Não há número para mostrar; tente de novo mais tarde.`;
  }
  if (metric.status === "MISSING_REQUIRED_CRITERIA") {
    return `${metric.code} — ${metric.name} em ${scope}, competência ${month}: a competência ainda está aberta ou o corte da cópia antecede o encerramento. O número aparece depois do processamento.`;
  }
  if (metric.status === "SOURCE_PENDING") {
    return `${metric.code} — ${metric.name} em ${scope}, competência ${month}: o processamento dessa competência ainda está pendente.`;
  }
  return `${metric.code} — ${metric.name}: não foi possível calcular a métrica neste recorte.`;
}

/**
 * Métricas agregadas do indicador, no recorte autorizado da sessão. A pessoa só vê o que o perfil libera para a
 * tela de indicadores (perfil PEC com indicadores gerais ou lotação autorizada), e o recorte é o mesmo da tela.
 */
export async function metricsAnswer(user: LocalPrincipal, code: IndicatorCode, params: ScreenParams): Promise<StructuredAnswer> {
  if (user.role !== "admin" && user.pecIdentity && !user.generalIndicators) {
    return { content: "O seu perfil no PEC não permite consultar indicadores. Peça à gestão para revisar o seu perfil.", links: [] };
  }
  const unit = await resolveUnit(user, "/local/indicators", params);
  if (!unit) return { content: "Não encontrei uma unidade em que você possa consultar indicadores. Confira com a gestão a sua lotação.", links: [] };
  // Indicador é sempre de equipe: sem INE na tela, usa a primeira equipe ativa da unidade que a sessão pode ver.
  const ine = unit.ine ?? (await listPecTeams()).find(team => team.cnes === unit.cnes)?.ine;
  if (!ine) return { content: "Não encontrei uma equipe ativa nesta unidade para calcular o indicador. Confira a lotação com a gestão.", links: [] };
  const freshness = await loadPecFreshness().catch(() => null);
  const month = reportMonth(params, freshness);
  let metric: AggregateMetric;
  try {
    const data = await loadIndicators({ cnes: unit.cnes, ine, month, codes: [code] }, readCvatComplements());
    const row = data.indicators.find(indicator => indicator.code === code)?.history.find(item => item.referenceMonth === month);
    metric = metricContract(row, { code, name: INDICATOR_NAMES[code], month, cnes: unit.cnes, ine, through: data.sourceThrough });
  } catch {
    metric = metricContract(undefined, { code, name: INDICATOR_NAMES[code], month, cnes: unit.cnes, ine });
  }
  const teamName = unit.teamName ?? (await listPecTeams()).find(team => team.cnes === unit.cnes && team.ine === ine)?.name;
  const scope = `${unit.unitName}${teamName ? `, equipe ${teamName}` : ""}`;
  const query = new URLSearchParams({ code, cnes: unit.cnes, ine, competencia: month });
  return {
    content: `${metricText(metric, scope)}${freshnessNote(freshness)}`,
    links: [{ label: `Abrir o indicador ${code}`, href: `/indicador?${query}` }],
  };
}

/* ---------- Estado dos relatórios ---------- */

export type ReportState = { kind: string; month: string; status: string; ready: boolean };

/** Estado operacional dos relatórios recorrentes: tipo, competência, estado e se há arquivo para baixar. */
export function reportStateAnswer(jobs: ReportState[]): StructuredAnswer {
  if (!jobs.length) {
    return { content: "Você não tem relatórios recorrentes. Para criar um, abra a Deda IA no canto inferior direito, entre em Tarefas > Relatórios recorrentes e escolha o tipo, a unidade e a repetição.", links: [] };
  }
  const ready = jobs.filter(job => job.ready).length;
  const lines = jobs.slice(0, 8).map(job =>
    `• ${job.kind} · ${job.month.slice(5)}/${job.month.slice(0, 4)}: ${job.status}${job.ready ? " — o arquivo está disponível na aba Tarefas" : ""}.`);
  return {
    content: `Seus relatórios recorrentes: ${jobs.length}, sendo ${ready} pronto${ready === 1 ? "" : "s"} para baixar.\n${lines.join("\n")}\n\nO arquivo é gerado pelo aplicativo e baixado por você na aba Tarefas; eu só acompanho o estado, sem abrir nem resumir o conteúdo.`,
    links: [],
  };
}

/* ---------- Visitas ---------- */

type VisitRow = { cns: string; name: string | null; lastForm: string | null; lastProcessed: string | null };

/** ACS com visita nos últimos 12 meses (fichas ou fatos): quem saiu da equipe há anos não entra na resposta. */
async function lastVisitsByAcs(cnes: string, ine: string | undefined): Promise<VisitRow[]> {
  const processed = await queryPEC<{ cns: string; name: string | null; day: string | null }>(`
    SELECT btrim(p.nu_cns) AS cns, max(p.no_profissional) AS name, to_char(to_date(max(v.co_dim_tempo)::text, 'YYYYMMDD'), 'YYYY-MM-DD') AS day
    FROM tb_fat_visita_domiciliar v
    JOIN tb_dim_profissional p ON p.co_seq_dim_profissional = v.co_dim_profissional
    JOIN tb_dim_cbo c ON c.co_seq_dim_cbo = v.co_dim_cbo AND c.nu_cbo IN ('515105', '322255')
    JOIN tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude = v.co_dim_unidade_saude AND u.nu_cnes = $1
    LEFT JOIN tb_dim_equipe e ON e.co_seq_dim_equipe = v.co_dim_equipe
    WHERE ($2::text IS NULL OR e.nu_ine = $2) AND nullif(btrim(p.nu_cns), '') IS NOT NULL
      AND v.co_dim_tempo <= to_char(now() AT TIME ZONE 'America/Bahia', 'YYYYMMDD')::bigint
      AND v.co_dim_tempo >= to_char((now() AT TIME ZONE 'America/Bahia') - interval '12 months', 'YYYYMMDD')::bigint
    GROUP BY btrim(p.nu_cns)`, [cnes, ine ?? null], { timeoutMs: 10_000 });
  // Fichas recebidas, antes do processamento: mostram se a visita foi feita e só não entrou nos números ainda.
  const forms = await queryPEC<{ cns: string; day: string | null }>(`
    SELECT btrim(p.nu_cns) AS cns, to_char(max(f.dt_ficha), 'YYYY-MM-DD') AS day
    FROM tb_cds_ficha_visita_domiciliar f
    JOIN tb_cds_prof p ON p.co_seq_cds_prof = f.co_cds_prof
    WHERE p.nu_cnes = $1 AND ($2::text IS NULL OR p.nu_ine = $2) AND p.nu_cbo_2002 IN ('515105', '322255')
      AND f.dt_ficha <= now() AND f.dt_ficha >= now() - interval '12 months' AND nullif(btrim(p.nu_cns), '') IS NOT NULL
    GROUP BY btrim(p.nu_cns)`, [cnes, ine ?? null], { timeoutMs: 10_000 }).catch(() => [] as { cns: string; day: string | null }[]);
  const rows = new Map<string, VisitRow>();
  for (const row of processed) rows.set(row.cns, { cns: row.cns, name: row.name, lastForm: null, lastProcessed: row.day });
  for (const row of forms) {
    const current = rows.get(row.cns) ?? { cns: row.cns, name: null, lastForm: null, lastProcessed: null };
    rows.set(row.cns, { ...current, lastForm: row.day });
  }
  return [...rows.values()];
}

/**
 * Última visita de cada ACS do recorte, pelas fichas recebidas e pelas visitas já processadas, e o motivo provável de
 * um alerta de dias sem visita. Exige a mesma permissão e o mesmo recurso de lotação das telas de visita.
 */
export async function visitAnswer(user: LocalPrincipal, question: string, params: ScreenParams): Promise<StructuredAnswer> {
  if (user.role !== "admin" && !satisfies(user.permissions, [["page:eventos-visita"]])) {
    return { content: "As visitas dos ACS ficam em Gestão ACS, mas o seu perfil não tem acesso a essa tela. Peça à gestão para revisar suas permissões.", links: [] };
  }
  const unit = await resolveUnit(user, "/local/acs/overview", params);
  if (!unit) { return { content: "Não encontrei uma unidade em que você possa consultar as visitas dos ACS. Confira com a gestão o recurso de visitas na sua lotação.", links: [] }; }
  const [rows, freshness] = await Promise.all([lastVisitsByAcs(unit.cnes, unit.ine), loadPecFreshness().catch(() => null)]);
  // Nome do ACS citado: de preferência a palavra logo após "ACS"/"agente"; senão palavras inteiras de 4+ letras,
  // fora as partículas e o vocabulário da própria pergunta ("dias", "visita"...), que também são sobrenomes comuns.
  const asked = question.match(/\b(?:ACS|[Aa]gente(?: comunit[aá]ri[oa])?(?: de sa[uú]de)?)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\p{L}]+)/u)?.[1];
  const stop = new Set(["de", "da", "das", "do", "dos", "e", "dias", "visita", "visitas", "ultima", "ultimas", "alerta", "atencao", "aviso",
    "esta", "qual", "quais", "quantos", "quantas", "equipe", "unidade", "realizada", "realizou", "sem", "porque", "assim"]);
  const tokens = new Set(normalize(question).split(/[^a-z0-9]+/).filter(token => token.length >= 4 && !stop.has(token)));
  const nameParts = (name: string) => normalize(name).split(/\s+/);
  const named = asked
    ? rows.filter(row => row.name && nameParts(row.name).includes(normalize(asked)))
    : rows.filter(row => row.name && nameParts(row.name).some(part => tokens.has(part)));
  const missingName = asked && !named.length ? asked : null;
  const shown = (named.length ? named : rows)
    .map(row => ({ ...row, latest: [row.lastForm, row.lastProcessed].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null }))
    .sort((a, b) => (a.latest ?? "").localeCompare(b.latest ?? ""))
    .slice(0, 8);
  const scope = `${unit.unitName}${unit.teamName ? `, equipe ${unit.teamName}` : ""}`;
  const query = new URLSearchParams({ cnes: unit.cnes, ...(unit.ine ? { ine: unit.ine } : {}), ...(params.competencia ? { competencia: params.competencia } : {}) });
  const links = [{ label: "Abrir Gestão ACS", href: `/acs?${query}` }, { label: "Abrir Cidadãos visitados", href: `/cidadaos-visitados?${query}` }];
  if (!shown.length) {
    return { content: `Não há visitas de ACS registradas nos últimos 12 meses para ${scope}.${freshnessNote(freshness)} Confira se as fichas de visita foram enviadas ao PEC.`, links };
  }
  const lines = shown.map(row => {
    const who = row.name ?? `ACS com CNS final ${row.cns.slice(-4)}`;
    const form = row.lastForm ? `última ficha recebida em ${dateBr(row.lastForm)} (${daysSince(row.lastForm)} dias)` : "nenhuma ficha recebida";
    const processed = row.lastProcessed ? `nos números do painel: ${dateBr(row.lastProcessed)}` : "ainda sem visita processada";
    return `• ${who}: ${form}; ${processed}.`;
  });
  const behind = shown.some(row => row.lastForm && (!row.lastProcessed || row.lastForm > row.lastProcessed));
  const why = freshness?.stale && behind
    ? `O alerta de dias sem visita conta a partir das visitas processadas pelo PEC, que vão até ${dateBr(freshness.factsThrough)}. Quando a ficha recebida é mais recente que a data do painel, a visita foi feita, mas ainda não entrou nos números: o PEC precisa rodar o processamento.`
    : "Quando a ficha mais recente também é antiga, a visita não foi registrada no período: vale conversar com o ACS e conferir o envio das fichas.";
  const notFound = missingName ? `Não encontrei visita de ACS com o nome ${missingName} nos últimos 12 meses em ${scope}. ` : "";
  return { content: `${notFound}Última visita de cada ACS em ${scope}:\n${lines.join("\n")}\n\n${why}`, links };
}

/** Resposta com dados ou link para a pergunta; null quando a Deda deve seguir a orientação geral. */
export async function structuredAnswer(user: LocalPrincipal, question: string, params: ScreenParams, reportState?: () => ReportState[]): Promise<StructuredAnswer | null> {
  const operation = operationFor(question);
  if (operation.kind === "reportState") return reportState ? reportStateAnswer(reportState()) : null;
  if (operation.kind === "metrics") return metricsAnswer(user, operation.code, params);
  if (operation.kind === "report") return reportAnswer(user, operation.intent, params);
  if (isVisitQuestion(question)) return visitAnswer(user, question, params);
  return null;
}
