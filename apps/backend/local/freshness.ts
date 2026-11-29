import { TRPCError } from "@trpc/server";
import { AggregateCache } from "./cache";
import { queryPEC } from "./pec-db";

/**
 * Atualidade dos dados do PEC local, sem dado nominal. O painel lê indicadores, visitas e relatórios das tabelas de
 * fatos (tb_fat_*), preenchidas pelo processamento interno do PEC; as fichas e os atendimentos chegam antes, nas
 * tabelas de origem. Quando o processamento atrasa, o painel mostra um retrato antigo mesmo com a réplica em dia.
 */
/** Rodada noturna mais recente do processamento do PEC (tb_dado_rel_processamento), com a etapa em que parou. */
export type PecProcessingRun = {
  /** Início da rodada (data e hora). */
  startedAt: string;
  /** Conclusão da rodada; nula quando ela não terminou. */
  completedAt: string | null;
  /** Nome da etapa em que o PEC registrou a interrupção, como "Carga dos cadastros". */
  interruptedStage: string | null;
};

export type PecFreshness = {
  /** Último dia com fatos processados (atendimento individual ou visita domiciliar), AAAA-MM-DD. */
  factsThrough: string | null;
  /** Último registro de processamento dos lotes recebidos (tb_relatorio_processamento), data e hora. */
  processedAt: string | null;
  /** Rodada noturna mais recente do processamento, concluída ou não. */
  lastRun: PecProcessingRun | null;
  /** Última rodada noturna concluída por inteiro (data e hora). */
  lastCompletedAt: string | null;
  /** Última ficha de visita domiciliar recebida (data e hora), antes do processamento. */
  formsThrough: string | null;
  /** Último atendimento iniciado no PEC (data e hora). */
  attendancesThrough: string | null;
  /** Dias entre o registro mais recente nas tabelas de origem e o último dia processado. */
  lagDays: number | null;
  /** Atraso maior que 2 dias: o painel deve avisar que os números estão defasados. */
  stale: boolean;
  checkedAt: string;
};

type SingleResult = { ok: true; value: string | null } | { ok: false; value: null };

const cache = new AggregateCache<{ data: PecFreshness; cacheable: boolean }>(5 * 60_000, 1);

/** Cada leitura é independente: uma tabela ausente ou lenta não impede as demais, mas marca o resultado como não cacheável. */
async function single(sql: string): Promise<SingleResult> {
  try {
    const [row] = await queryPEC<{ value: string | null }>(sql, [], { timeoutMs: 6_000 });
    return { ok: true, value: row?.value ?? null };
  } catch {
    return { ok: false, value: null };
  }
}

/** A rodada chega como JSON numa única leitura; um formato inesperado vira ausência, sem derrubar o selo. */
export function processingRunFrom(raw: string | null): PecProcessingRun | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof PecProcessingRun, unknown>>;
    if (typeof value.startedAt !== "string") return null;
    const text = (field: unknown) => typeof field === "string" && field.trim() ? field.trim() : null;
    return { startedAt: value.startedAt, completedAt: text(value.completedAt), interruptedStage: text(value.interruptedStage) };
  } catch {
    return null;
  }
}

function processingRunsFrom(raw: string | null): { lastRun: PecProcessingRun | null; lastCompletedAt: string | null } {
  if (!raw) return { lastRun: null, lastCompletedAt: null };
  try {
    const parsed = JSON.parse(raw) as { lastRun?: unknown; lastCompletedAt?: unknown };
    const lastRun = parsed.lastRun ? processingRunFrom(JSON.stringify(parsed.lastRun)) : null;
    const lastCompletedAt = typeof parsed.lastCompletedAt === "string" && parsed.lastCompletedAt.trim()
      ? parsed.lastCompletedAt.trim()
      : null;
    return { lastRun, lastCompletedAt };
  } catch {
    return { lastRun: null, lastCompletedAt: null };
  }
}

const day = (value: string | null) => value?.slice(0, 10) ?? null;
function daysBetween(later: string, earlier: string): number | null {
  const laterMs = Date.parse(later.slice(0, 10));
  const earlierMs = Date.parse(earlier.slice(0, 10));
  if (!Number.isFinite(laterMs) || !Number.isFinite(earlierMs)) return null;
  return Math.floor((laterMs - earlierMs) / 86_400_000);
}

export function freshnessFrom(values: Omit<PecFreshness, "lagDays" | "stale" | "checkedAt">, checkedAt = new Date().toISOString()): PecFreshness {
  const latestSource = [day(values.formsThrough), day(values.attendancesThrough)].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  const rawLag = latestSource && values.factsThrough ? daysBetween(latestSource, values.factsThrough) : null;
  const lagDays = rawLag !== null ? Math.max(0, rawLag) : null;
  return { ...values, lagDays, stale: lagDays !== null && lagDays > 2, checkedAt };
}

export async function loadPecFreshness() {
  return (await cache.read("pec", async () => {
    const todayKey = "to_char(now() AT TIME ZONE 'America/Bahia', 'YYYYMMDD')::bigint";
    // Colunas timestamp without time zone no PEC são comparadas no fuso das unidades; timestamptz usa AT TIME ZONE.
    const nowLocal = "(now() AT TIME ZONE 'America/Bahia')";
    const local = (column: string) => `to_char(${column} AT TIME ZONE 'America/Bahia', 'YYYY-MM-DD"T"HH24:MI')`;
    // Dois lotes de 3 consultas evitam saturar o pool padrão do PEC (max: 3).
    const [visitsRes, attendancesRes, processedRes] = await Promise.all([
      single(`SELECT to_char(to_date(max(co_dim_tempo)::text, 'YYYYMMDD'), 'YYYY-MM-DD') AS value FROM tb_fat_visita_domiciliar WHERE co_dim_tempo >= 19000101 AND co_dim_tempo <= ${todayKey}`),
      single(`SELECT to_char(to_date(max(co_dim_tempo)::text, 'YYYYMMDD'), 'YYYY-MM-DD') AS value FROM tb_fat_atendimento_individual WHERE co_dim_tempo >= 19000101 AND co_dim_tempo <= ${todayKey}`),
      single(`SELECT to_char(max(dt_processamento), 'YYYY-MM-DD"T"HH24:MI') AS value FROM tb_relatorio_processamento WHERE dt_processamento <= ${nowLocal}`),
    ]);
    const [formsRes, attendancesSrcRes, runsRes] = await Promise.all([
      single(`SELECT to_char(max(dt_ficha), 'YYYY-MM-DD"T"HH24:MI') AS value FROM tb_cds_ficha_visita_domiciliar WHERE dt_ficha <= ${nowLocal}`),
      single(`SELECT to_char(max(dt_inicio), 'YYYY-MM-DD"T"HH24:MI') AS value FROM tb_atend WHERE dt_inicio <= ${nowLocal}`),
      single(`SELECT json_build_object(
        'lastRun', (
          SELECT json_build_object('startedAt', ${local("dt_processamento_inicio")}, 'completedAt', ${local("dt_processamento_conclusao")}, 'interruptedStage', no_etapa_interrompida)
          FROM tb_dado_rel_processamento WHERE dt_processamento_inicio <= now() ORDER BY dt_processamento_inicio DESC LIMIT 1
        ),
        'lastCompletedAt', (
          SELECT ${local("max(dt_processamento_conclusao)")} FROM tb_dado_rel_processamento WHERE dt_processamento_conclusao <= now()
        )
      )::text AS value`),
    ]);

    const results = [visitsRes, attendancesRes, processedRes, formsRes, attendancesSrcRes, runsRes];
    if (results.every(result => !result.ok)) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Atualidade do PEC indisponível." });
    }

    const factsThrough = [visitsRes.value, attendancesRes.value].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
    const { lastRun, lastCompletedAt } = processingRunsFrom(runsRes.value);
    return {
      data: freshnessFrom({
        factsThrough,
        processedAt: processedRes.value,
        lastRun,
        lastCompletedAt,
        formsThrough: formsRes.value,
        attendancesThrough: attendancesSrcRes.value,
      }),
      cacheable: results.every(result => result.ok),
    };
  }, entry => entry.cacheable)).value.data;
}
