import { z } from "zod";
import { acsMicroareaSql, acsScopeSchema, acsToday, acsDateKey } from "./acs-visits";
import { shiftApsCompetence } from "@shared/aps-competence";
import { requireActiveTeam } from "./pec-directory";
import { queryPEC } from "./pec-db";

export const cohortScope = acsScopeSchema.extend({
  area: z.string().regex(/^(?:\d{2}|unknown)$/).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.number().int().min(1).max(500).default(1),
  sort: z.enum(["name", "birth", "age", "mother", "area", "recent"]).default("name"),
  descending: z.boolean().default(false),
}).strict();

export const citizenVisitsRequest = cohortScope.extend({
  window: z.enum(["month", "five"]).default("five"),
  day: z.iso.date().optional(),
  cbo: z.enum(["515105", "322255"]).optional(),
  professional: z.string().regex(/^[1-9]\d{0,12}$/).optional(),
  outcome: z.enum(["1", "2", "3", "unknown"]).optional(),
  recency: z.enum(["all", "recent", "over30", "outside", "unrecorded", "unsuccessful"]).default("all"),
  segment: z.enum(["all", "pregnancy", "hypertension", "diabetes", "children", "older"]).default("all"),
}).refine(input => !input.day || input.day.startsWith(input.month + "-") && input.day <= acsToday());

export const cohortDetailRequest = acsScopeSchema.extend({
  citizen: z.string().regex(/^[1-9]\d{0,17}$/),
}).strict();

export const cohortPageSize = 30;

export function cohortPeriod(month: string, months: number, day?: string) {
  const end = new Date(Date.parse(shiftApsCompetence(month, 1) + "-01T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const asOf = day ?? (end < acsToday() ? end : acsToday());
  const start = day ?? shiftApsCompetence(month, 1 - months) + "-01";
  return { start, asOf, from: acsDateKey(start), through: acsDateKey(asOf), queriedAt: new Date().toISOString() };
}

export const pecDay = (key: string) => `to_char(to_date(${key}::text, 'YYYYMMDD'), 'YYYY-MM-DD')`;

// Vínculo vigente. A tabela do PEC tem uma chave única por cidadão. A pessoa
// ativa para exibição é o cadastro principal, sem correspondência por nome ou documento.
export const currentCohort = `
  population AS (
    SELECT c.co_seq_cidadao AS citizen,
      coalesce(nullif(btrim(c.no_social),''), nullif(btrim(c.no_cidadao),'')) AS name,
      c.dt_nascimento::date AS birth, nullif(btrim(c.no_mae),'') AS mother,
      ${acsMicroareaSql("c.nu_micro_area")} AS area,
      v.co_unico_cadastro_individual AS ci
    FROM public.tb_cidadao_vinculacao_equipe v
    JOIN public.tb_cidadao c ON c.co_seq_cidadao=v.co_cidadao
    WHERE v.nu_cnes=$1 AND v.nu_ine=$2
      AND v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0
      AND c.st_ativo_para_exibicao=1 AND c.st_ativo=1 AND c.st_faleceu=0
      AND c.dt_obito IS NULL AND coalesce(c.st_fora_area,0)=0
      AND ${acsMicroareaSql("c.nu_micro_area")} <> 'FA'
      AND (c.dt_nascimento IS NULL OR c.dt_nascimento::date <= current_date)
  )`;

export function factIdentity(cohort: "population" | "selected") {
  return `
    aliases AS (
      SELECT citizen, citizen AS original FROM ${cohort}
      UNION
      SELECT p.citizen, g.co_cidadao FROM ${cohort} p
      JOIN public.tb_cidadao_grupo g ON g.co_cidadao_master=p.citizen
      WHERE NOT EXISTS (
        SELECT 1 FROM public.tb_cidadao_grupo conflict
        WHERE conflict.co_cidadao=g.co_cidadao AND conflict.co_cidadao_master<>p.citizen
      )
    ), fact_people AS (
      SELECT a.citizen, f.co_seq_fat_cidadao_pec AS fact
      FROM aliases a JOIN public.tb_fat_cidadao_pec f ON f.co_cidadao=a.original
    )`;
}

export const populationSearch = `($5::text IS NULL OR p.area=$5) AND ($6::text IS NULL OR
  strpos(lower(coalesce(p.name,'')),lower($6)) > 0 OR
  EXISTS (SELECT 1 FROM public.tb_cidadao n WHERE n.co_seq_cidadao=p.citizen AND strpos(lower(n.no_cidadao),lower($6)) > 0))`;
const orderColumns = { name: "name", birth: "birth", age: "age", mother: "mother", area: "area", recent: "last", ci: "ci" } as const;
export function cohortOrder(input: { sort: keyof typeof orderColumns; descending: boolean }) {
  return `${orderColumns[input.sort]} ${input.descending ? "DESC" : "ASC"} NULLS LAST, citizen`;
}

type VisitRow = {
  citizen: string; name: string | null; birth: string | null; age: number | null; mother: string | null;
  area: string; last: string | null; days: number | null; attempt: string | null;
  outcome: string | null; worker: string | null; eventArea: string | null;
  events: number; completed: number; refused: number; absent: number;
};
type VisitTotals = {
  population: number; recorded: number; completed: number; recent: number; over30: number;
  noEvents: number; noCompleted: number; outside: number; unknown: number; events: number;
  completedEvents: number; absent: number; refused: number;
};
type VisitResult = {
  rows: VisitRow[]; total: number; totals: VisitTotals; areas: Array<VisitTotals & { area: string; workers: string[] }>;
  cells: Array<{ latitude: number; longitude: number; count: number }>; unlocated: number; hidden: number;
  latestObserved: string | null;
};

const visitTotals = `
  count(*)::int AS population,
  count(*) FILTER (WHERE events>0)::int AS recorded,
  count(*) FILTER (WHERE completed>0)::int AS completed,
  count(*) FILTER (WHERE completed>0 AND days<=30)::int AS recent,
  count(*) FILTER (WHERE completed>0 AND days>30)::int AS "over30",
  count(*) FILTER (WHERE events=0)::int AS "noEvents",
  count(*) FILTER (WHERE completed=0)::int AS "noCompleted",
  count(*) FILTER (WHERE completed=0 AND last IS NOT NULL)::int AS outside,
  coalesce(sum(unknown),0)::int AS unknown,
  coalesce(sum(events),0)::int AS events,
  coalesce(sum(completed),0)::int AS "completedEvents",
  coalesce(sum(absent),0)::int AS absent,
  coalesce(sum(refused),0)::int AS refused`;

export async function loadCitizenVisits(input: z.infer<typeof citizenVisitsRequest>, signal?: AbortSignal) {
  const team = await requireActiveTeam(input);
  const period = cohortPeriod(input.month, input.window === "five" ? 5 : 1, input.day);
  const order = cohortOrder(input);
  const [result] = await queryPEC<VisitResult>(`
    WITH ${currentCohort}, ${factIdentity("population")},
    scope_units AS (SELECT co_seq_dim_unidade_saude AS id FROM public.tb_dim_unidade_saude WHERE nu_cnes=$1),
    scope_teams AS (SELECT co_seq_dim_equipe AS id FROM public.tb_dim_equipe WHERE nu_ine=$2),
    visits AS (
      SELECT fp.citizen, v.co_seq_fat_visita_domiciliar AS id, v.co_dim_tempo AS day,
        CASE WHEN d.nu_identificador IN ('1','2','3') THEN d.nu_identificador ELSE 'unknown' END AS outcome,
        v.co_dim_profissional AS worker, ${acsMicroareaSql("v.nu_micro_area")} AS event_area,
        v.nu_latitude AS lat, v.nu_longitude AS lon
      FROM fact_people fp
      JOIN public.tb_fat_visita_domiciliar v ON v.co_fat_cidadao_pec=fp.fact
      JOIN scope_units u ON u.id=v.co_dim_unidade_saude
      JOIN scope_teams t ON t.id=v.co_dim_equipe
      JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=v.co_dim_cbo AND c.nu_cbo IN ('515105','322255')
      LEFT JOIN public.tb_dim_desfecho_visita d ON d.co_seq_dim_desfecho_visita=v.co_dim_desfecho_visita
      WHERE v.co_dim_tempo BETWEEN 19000101 AND $4
        AND ($7::text IS NULL OR c.nu_cbo=$7)
        AND ($8::bigint IS NULL OR v.co_dim_profissional=$8 OR EXISTS (
          SELECT 1 FROM public.tb_dim_profissional original JOIN public.tb_dim_profissional equivalent
            ON equivalent.nu_cns=original.nu_cns AND equivalent.st_registro_valido=1
          WHERE original.co_seq_dim_profissional=$8 AND original.st_registro_valido=1
            AND btrim(original.nu_cns) ~ '^[0-9]{15}$' AND equivalent.co_seq_dim_profissional=v.co_dim_profissional
        ))
    ), visit_counts AS (
      SELECT citizen, max(day) FILTER (WHERE outcome='1') AS last_completed,
        count(*) FILTER (WHERE day >= $3)::int AS events,
        count(*) FILTER (WHERE day >= $3 AND outcome='1')::int AS completed,
        count(*) FILTER (WHERE day >= $3 AND outcome='2')::int AS refused,
        count(*) FILTER (WHERE day >= $3 AND outcome='3')::int AS absent,
        count(*) FILTER (WHERE day >= $3 AND outcome='unknown')::int AS unknown
      FROM visits GROUP BY citizen
    ), attempts AS (
      SELECT DISTINCT ON (citizen) citizen, day, outcome, worker, event_area, lat, lon
      FROM visits ORDER BY citizen, day DESC, id DESC
    ), people AS (
      SELECT p.citizen::text, p.name,p.birth::text,p.mother,p.area,
        CASE WHEN p.birth <= $11::date THEN extract(year FROM age($11::date, p.birth))::int END AS age,
        ${pecDay("v.last_completed")} AS last,
        $11::date - to_date(v.last_completed::text, 'YYYYMMDD') AS days,
        ${pecDay("a.day")} AS attempt,a.outcome,
        CASE WHEN w.st_registro_valido=1 THEN nullif(btrim(w.no_profissional),'') END AS worker,
        a.event_area AS "eventArea", a.lat, a.lon,
        coalesce(v.events,0) AS events, coalesce(v.completed,0) AS completed,
        coalesce(v.refused,0) AS refused, coalesce(v.absent,0) AS absent, coalesce(v.unknown,0) AS unknown
      FROM population p LEFT JOIN visit_counts v USING(citizen) LEFT JOIN attempts a USING(citizen)
      LEFT JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=a.worker
      WHERE ${populationSearch} AND CASE $16::text
        WHEN 'children' THEN p.birth<=$11::date AND p.birth>$11::date-interval '6 years'
        WHEN 'older' THEN p.birth<=$11::date-interval '60 years'
        WHEN 'pregnancy' THEN EXISTS (SELECT 1 FROM public.tb_fat_cad_individual ci
          JOIN fact_people fp ON fp.fact=ci.co_fat_cidadao_pec AND fp.citizen=p.citizen
          WHERE ci.nu_uuid_ficha=p.ci AND ci.co_dim_tempo<=$4 AND ci.co_dim_tempo_validade>=$4 AND ci.st_recusa_cadastro=0 AND ci.st_gestante=1)
        WHEN 'hypertension' THEN EXISTS (SELECT 1 FROM public.tb_fat_cad_individual ci
          JOIN fact_people fp ON fp.fact=ci.co_fat_cidadao_pec AND fp.citizen=p.citizen
          WHERE ci.nu_uuid_ficha=p.ci AND ci.co_dim_tempo<=$4 AND ci.co_dim_tempo_validade>=$4 AND ci.st_recusa_cadastro=0 AND ci.st_hipertensao_arterial=1)
        WHEN 'diabetes' THEN EXISTS (SELECT 1 FROM public.tb_fat_cad_individual ci
          JOIN fact_people fp ON fp.fact=ci.co_fat_cidadao_pec AND fp.citizen=p.citizen
          WHERE ci.nu_uuid_ficha=p.ci AND ci.co_dim_tempo<=$4 AND ci.co_dim_tempo_validade>=$4 AND ci.st_recusa_cadastro=0 AND ci.st_diabete=1)
        ELSE true END
    ), matching AS (
      SELECT * FROM people p WHERE ($9::text IS NULL OR (p.events>0 AND p.outcome=$9))
        AND CASE $10::text
          WHEN 'recent' THEN p.completed>0 AND p.days<=30
          WHEN 'over30' THEN p.completed>0 AND p.days>30
          WHEN 'outside' THEN p.completed=0 AND p.last IS NOT NULL
          WHEN 'unrecorded' THEN p.completed=0
          WHEN 'unsuccessful' THEN p.events>0 AND p.outcome IN ('2','3')
          ELSE true END
    ), batch AS (
      SELECT citizen,name,birth,mother,area,age,last,days,attempt,outcome,worker,"eventArea",events,completed,absent,refused
      FROM matching ORDER BY ${order} LIMIT $12 OFFSET $13
    ), grouped AS (SELECT area, ${visitTotals}, coalesce(array_agg(DISTINCT worker ORDER BY worker)
      FILTER (WHERE events>0 AND worker IS NOT NULL),ARRAY[]::text[]) AS workers FROM people GROUP BY area),
    bins AS (
      SELECT floor(lat*100)::int AS latitude, floor(lon*100)::int AS longitude,count(*)::int AS count
      FROM matching WHERE events>0 AND lat BETWEEN -35 AND 6 AND lon BETWEEN -74 AND -2 GROUP BY 1,2
    )
    SELECT (SELECT coalesce(json_agg(b ORDER BY ${order}),'[]') FROM batch b) AS rows,
      (SELECT count(*)::int FROM matching) AS total,
      (SELECT row_to_json(a) FROM (SELECT ${visitTotals} FROM people) a) AS totals,
      (SELECT coalesce(json_agg(g ORDER BY area),'[]') FROM grouped g) AS areas,
      (SELECT coalesce(json_agg(x ORDER BY latitude,longitude),'[]') FROM
        (SELECT * FROM bins WHERE count >= 5 ORDER BY count DESC,latitude,longitude LIMIT 250) x) AS cells,
      (SELECT count(*)::int FROM matching WHERE events>0 AND (lat BETWEEN -35 AND 6 AND lon BETWEEN -74 AND -2) IS NOT TRUE) AS unlocated,
      (SELECT coalesce(sum(count),0)::int FROM bins WHERE count<5) AS hidden,
      (SELECT ${pecDay("v.co_dim_tempo")} FROM public.tb_fat_visita_domiciliar v
        WHERE v.co_dim_tempo BETWEEN $14 AND $15 AND v.co_dim_cbo = ANY(ARRAY(
          SELECT c.co_seq_dim_cbo FROM public.tb_dim_cbo c WHERE c.nu_cbo IN ('515105','322255')
        )) ORDER BY v.co_dim_tempo DESC LIMIT 1) AS "latestObserved"
  `, [input.cnes, input.ine, period.from, period.through, input.area ?? null, input.search || null,
    input.cbo ?? null, input.professional ?? null, input.outcome ?? null, input.recency, period.asOf,
    cohortPageSize, (input.page - 1) * cohortPageSize, acsDateKey(shiftApsCompetence(acsToday().slice(0, 7), -18) + "-01"),
    acsDateKey(acsToday()), input.segment], { timeoutMs: 6_000, signal });
  return { ...result, team, period, page: input.page, pageSize: cohortPageSize, source: "PEC_LOCAL" as const };
}
