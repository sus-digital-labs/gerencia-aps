import { currentApsCompetence, shiftApsCompetence } from "@shared/aps-competence";
import { reportRequirement, satisfies, type ReportKindKey } from "@shared/rbac-access";
import { authorizeResourceScope, unitsForResource } from "./access";
import { loadPecFreshness, type PecFreshness } from "./freshness";
import { queryPEC } from "./pec-db";
import { listPecTeams } from "./pec-directory";
import type { LocalPrincipal } from "./users";

/**
 * Respostas da Deda a partir dos dados do PEC e dos links montados pelo servidor. O modelo de linguagem nunca gera
 * endereço: o link sai daqui, só para telas e unidades que a pessoa pode abrir, e só com parâmetros conhecidos.
 */
export type DedaLink = { label: string; href: string };
export type StructuredAnswer = { content: string; links: DedaLink[] };
export type ScreenParams = { cnes?: string; ine?: string; competencia?: string };

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const dateBr = (iso: string | null) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—";
const todayAtPec = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());
const daysSince = (iso: string, today = todayAtPec()) => Math.max(0, Math.floor((Date.parse(today) - Date.parse(iso.slice(0, 10))) / 86_400_000));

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
  if (!unit) return { content: "Não encontrei uma unidade em que você possa consultar as visitas dos ACS. Confira com a gestão o recurso de visitas na sua lotação.", links: [] };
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
export async function structuredAnswer(user: LocalPrincipal, question: string, params: ScreenParams): Promise<StructuredAnswer | null> {
  if (isVisitQuestion(question)) return visitAnswer(user, question, params);
  const intent = reportIntent(question);
  return intent ? reportAnswer(user, intent, params) : null;
}
