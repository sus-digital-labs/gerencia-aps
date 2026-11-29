import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { shiftApsCompetence } from "@shared/aps-competence";
import { queryPEC } from "./pec-db";
import { requireActiveTeam } from "./pec-directory";
import { acsScopeSchema } from "./acs-visits";
import { readCvatComplements, resolveCvatLink } from "./analytics/cvat-complements";
import { territorialMonth } from "./analytics/assessment-rules";
import { loadPecTerritorialEvidence } from "./analytics/pec-territorial";
import { competenceEnd } from "./analytics/pec-quality-source";
import {
  cohortDetailRequest, cohortOrder, cohortPageSize, cohortPeriod, cohortScope, currentCohort,
  factIdentity, pecDay, populationSearch,
} from "./territory-cohort";

export const followUpRequest = cohortScope.extend({
  sort: z.enum(["name", "birth", "age", "mother", "area", "recent", "ci"]).default("name"),
  group: z.enum(["all", "benefit", "older", "children"]).default("all"),
  status: z.enum(["all", "tracked", "pending", "no-practice", "ci-outdated"]).default("all"),
});

export const followScoreRequest = acsScopeSchema.strict();
export async function loadFollowScore(input: z.infer<typeof followScoreRequest>) {
  const team = await requireActiveTeam(input);
  if (!["70", "76"].includes(team.typeCode ?? "")) throw new TRPCError({ code: "FORBIDDEN", message: "Selecione uma eSF ou eAP." });
  const data = readCvatComplements();
  const months = [-5,-4,-3,-2,-1,0].map(offset => shiftApsCompetence(input.month,offset));
  const coverage = months.map(month => ({ month, record: data.records.get(`${input.cnes}/${input.ine}/${month}`) }));
  const ready = coverage.filter(({ record }) => record?.benefits && record.consolidation);
  const audited = ready.length ? await loadPecTerritorialEvidence(input, ready.map(row => row.month), true) : null;
  return { history: coverage.map(({ month, record }) => {
    const failure = (reason: string) => ({ month, cadastral: null, parameter: null, reason });
    const { benefits, consolidation } = record ?? {};
    if (!benefits || !consolidation) return failure("Faltam estratos PBF/BPC e dados de consolidação autorizados por equipe e competência.");
    if (consolidation.tieGroups.some(group => !resolveCvatLink(group.candidates))) return failure("Há empate territorial sem resolução nos dados de origem.");
    const count = benefits.withoutPriority+benefits.demographicOnly+benefits.benefitOnly+benefits.both;
    const pec = audited?.byMonth.get(month);
    const canCompare = pec?.cutoff && pec.cutoff >= competenceEnd(month) && pec.tracked === count && pec.linked>0;
    const dimensions = (referencePopulation: number, individualOnly: number, individualAndHousehold: number) => {
      const value = territorialMonth({
        referencePopulation, individualOnly, individualAndHousehold,
        trackedWithoutPriority: benefits.withoutPriority, trackedDemographicOnly: benefits.demographicOnly,
        trackedBenefitOnly: benefits.benefitOnly, trackedWithBothPriorities: benefits.both,
        attendanceCount: consolidation.attendanceCount, evaluations: consolidation.evaluations,
      });
      return { ...value, referencePopulation, count, individualOnly, individualAndHousehold };
    };
    return { month, reason: canCompare ? null : "A população histórica do PEC e os estratos complementares ainda precisam de conciliação.",
      parameter: dimensions(consolidation.referencePopulation,consolidation.individualOnly,consolidation.individualAndHousehold),
      cadastral: canCompare ? dimensions(pec.linked,pec.recent_individual-pec.recent_both,pec.recent_both) : null };
  }) };
}

const ci = `
  LEFT JOIN LATERAL (
    SELECT f.co_dim_tempo AS day, f.co_dim_profissional AS worker,
      CASE WHEN f.st_responsavel_familiar=1 THEN f.co_fat_cidadao_pec ELSE f.co_fat_cidadao_pec_responsvl END AS family,
      coalesce(f.st_beneficio_bolsa_familia=1 OR f.st_beneficio_prest_continuada=1,false) AS benefit,
      nullif(btrim(f.no_nome),'') IS NOT NULL AS name, f.dt_nascimento IS NOT NULL AS birth,
      (nullif(btrim(f.no_nome_mae),'') IS NOT NULL OR coalesce(f.st_desconhece_mae,0)=1) AS mother,
      (nullif(btrim(f.nu_cpf_cidadao),'') IS NOT NULL OR nullif(btrim(f.nu_cns),'') IS NOT NULL) AS identifier
    FROM public.tb_fat_cad_individual f JOIN public.tb_fat_cidadao_pec fp ON fp.co_seq_fat_cidadao_pec=f.co_fat_cidadao_pec
    JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=f.co_dim_equipe AND e.nu_ine=$2
    JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=f.co_dim_unidade_saude AND u.nu_cnes=$1
    JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha AND k.nu_identificador='2'
    WHERE f.nu_uuid_ficha=p.ci AND fp.co_cidadao=p.citizen AND f.st_recusa_cadastro=0 AND f.co_dim_tempo<=$4
    ORDER BY f.co_dim_tempo DESC,f.co_seq_fat_cad_individual DESC LIMIT 1
  ) ci ON true`;

const contactModels = [
  { category: "individual", table: "tb_fat_atendimento_individual", pk: "co_seq_fat_atd_ind", suffix: "_1", codes: "('4','9')", item: true, practice: true },
  { category: "odonto", table: "tb_fat_atendimento_odonto", pk: "co_seq_fat_atd_odnt", suffix: "_1", codes: "('5','9')", item: true, practice: true },
  { category: "collective", table: "tb_fat_atvdd_coletiva_part", pk: "co_seq_fat_atvdd_cltv_part", suffix: "", codes: "('6','9')", item: false, practice: true },
  { category: "food", table: "tb_fat_marca_consumo_alimnt", pk: "co_seq_fat_marca_con_almnt", suffix: "", codes: "('12','9')", item: false, practice: true },
  { category: "visit", table: "tb_fat_visita_domiciliar", pk: "co_seq_fat_visita_domiciliar", suffix: "", codes: "('8','9')", item: false, practice: true },
  { category: "vaccine", table: "tb_fat_vacinacao", pk: "co_seq_fat_vacinacao", suffix: "", codes: "('14','9')", item: true, practice: false },
  { category: "procedure", table: "tb_fat_proced_atend", pk: "co_seq_fat_proced_atend", suffix: "", codes: "('7','9')", item: true, practice: false },
] as const;

function contactFacts(model: typeof contactModels[number], history: boolean) {
  const { category, table, pk, suffix, codes, item, practice } = model;
  const categorySql = category === "individual" ? `CASE
    WHEN provider.kind='72' THEN 'emulti'
    WHEN cbo.nu_cbo LIKE '225%' OR cbo.nu_cbo LIKE '2231%' THEN 'medicine'
    WHEN cbo.nu_cbo LIKE '2235%' THEN 'nursing'
    ELSE 'individual' END` : `'${category}'`;
  return `SELECT fp.citizen, f.${pk}::bigint AS id, f.co_dim_tempo AS day,
      nullif(lower(btrim(f.nu_uuid_ficha)),'') AS form,
      ${item ? "f.nu_atendimento::text" : "NULL::text"} AS item,
      ${categorySql} AS category, '${category}' AS model,
      e.nu_ine AS ine, cbo.nu_cbo AS cbo, cbo.no_cbo AS occupation, k.ds_tipo_ficha AS fiche,
      ${practice} AND ${category === "visit" ? "coalesce(d.nu_identificador='1',false)" : "true"} AS practice,
      (k.nu_identificador IN ${codes} AND cbo.nu_cbo ~ '^[0-9]{6}$'
        AND p.st_registro_valido=1 AND nullif(btrim(f.nu_uuid_ficha),'') IS NOT NULL
        ${category === "visit" ? "AND coalesce(d.nu_identificador='1',false)" : ""}) IS TRUE AS usable
    FROM fact_people fp
    JOIN public.${table} f ON f.co_fat_cidadao_pec=fp.fact AND f.co_dim_tempo BETWEEN ${history ? "19000101" : "$3"} AND $4
    JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=f.co_dim_unidade_saude${suffix} AND u.nu_cnes=$1
    JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=f.co_dim_equipe${suffix}
    JOIN providers provider ON provider.ine=e.nu_ine
    LEFT JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha
    LEFT JOIN public.tb_dim_cbo cbo ON cbo.co_seq_dim_cbo=f.co_dim_cbo${suffix}
    LEFT JOIN public.tb_dim_profissional p ON p.co_seq_dim_profissional=f.co_dim_profissional${suffix}
    ${category === "visit" ? "LEFT JOIN public.tb_dim_desfecho_visita d ON d.co_seq_dim_desfecho_visita=f.co_dim_desfecho_visita" : ""}`;
}

function contacts(history = false) {
  return `provider_links AS (
      SELECT DISTINCT ON (l.co_seq_vinculacao_equipes) l.co_equipe_principal,l.co_tipo_auditoria
      FROM public.ta_vinculacao_equipes l
      JOIN public.tb_equipe t ON t.co_seq_equipe=l.co_equipe_vinculada AND t.nu_ine=$2
      JOIN public.tb_unidade_saude u ON u.co_seq_unidade_saude=t.co_unidade_saude AND u.nu_cnes=$1
      WHERE l.dt_auditoria < to_date($4::bigint::text,'YYYYMMDD') + 1
      ORDER BY l.co_seq_vinculacao_equipes,l.dt_auditoria DESC,l.co_seq_tavinculacaoequipes DESC
    ), providers AS (
      SELECT $2::text AS ine, ''::text AS kind
      UNION
      SELECT t.nu_ine,k.nu_ms::text FROM provider_links l
      JOIN public.tb_equipe t ON t.co_seq_equipe=l.co_equipe_principal AND t.nu_ine<>$2
      JOIN public.tb_unidade_saude u ON u.co_seq_unidade_saude=t.co_unidade_saude AND u.nu_cnes=$1
      JOIN public.tb_tipo_equipe k ON k.co_seq_tipo_equipe=t.tp_equipe AND k.nu_ms::text IN ('71','72')
      WHERE l.co_tipo_auditoria IN ('I','U') GROUP BY t.nu_ine,k.nu_ms
    ), facts AS (${contactModels.map(model => contactFacts(model, history)).join("\nUNION ALL\n")}),
    contact_keys AS (
      SELECT citizen, day, form, item,
        CASE WHEN model='visit' OR (item IS NULL AND model NOT IN ('collective','food')) THEN model END AS native_model,
        CASE WHEN model='visit' OR (item IS NULL AND model NOT IN ('collective','food')) THEN id END AS native_id,
        bool_or(practice) AS practice, min(category) AS category
      FROM facts WHERE usable AND day>=$3 GROUP BY 1,2,3,4,5,6
    )`;
}

type FollowRow = {
  citizen: string; name: string | null; birth: string | null; age: number | null; mother: string | null;
  area: string; ci: string | null; ciFill: number | null; ciOld: boolean; benefit: boolean; last: string | null; lastType: string | null;
  contacts: number; practices: number; tracked: boolean;
};
type FollowTotals = { population: number; tracked: number; ciFresh: number; missingPractice: number };
type FollowResult = { rows: FollowRow[]; total: number; totals: FollowTotals; areas: Array<FollowTotals & { area: string }> };

const followTotals = `count(*)::int AS population, count(*) FILTER (WHERE tracked)::int AS tracked,
      count(*) FILTER (WHERE NOT "ciOld")::int AS "ciFresh", count(*) FILTER (WHERE practices=0)::int AS "missingPractice"`;

export async function loadFollowUp(input: z.infer<typeof followUpRequest>, signal?: AbortSignal) {
  const team = await requireActiveTeam(input);
  if (!["70", "76"].includes(team.typeCode ?? "")) throw new TRPCError({ code: "FORBIDDEN", message: "Selecione uma eSF ou eAP." });
  const period = cohortPeriod(input.month, 12);
  const renewal = Number(shiftApsCompetence(input.month, -23).replace("-", "") + "01");
  const order = cohortOrder(input);
  const [result] = await queryPEC<FollowResult>(`
    WITH ${currentCohort}, selected AS (
      SELECT p.*, ci.day AS ci_day, coalesce(ci.benefit,false) AS benefit,
        25*(ci.name::int+ci.birth::int+ci.mother::int+ci.identifier::int) AS "ciFill",
        CASE WHEN p.birth <= $7::date THEN extract(year FROM age($7::date,p.birth))::int END AS age
      FROM population p ${ci}
      WHERE ${populationSearch}
      AND CASE $10::text WHEN 'benefit' THEN ci.benefit AND ci.day >= $12
        WHEN 'children' THEN p.birth <= $7::date AND p.birth > $7::date - interval '5 years'
        WHEN 'older' THEN p.birth <= $7::date - interval '60 years' ELSE true END
    ), ${factIdentity("selected")}, ${contacts()},
    counts AS (SELECT citizen, count(*)::int AS contacts, count(*) FILTER (WHERE practice)::int AS practices
      FROM contact_keys GROUP BY citizen),
    latest AS (SELECT DISTINCT ON (citizen) citizen,day,category FROM facts WHERE usable ORDER BY citizen,day DESC,model,id DESC),
    people AS (
      SELECT p.citizen::text,p.name,p.birth::text,p.mother,p.area,p.age,p.benefit,
        ${pecDay("p.ci_day")} AS ci, p."ciFill", p.ci_day IS NULL OR p.ci_day < $12 AS "ciOld",
        ${pecDay("l.day")} AS last,l.category AS "lastType",
        coalesce(c.contacts,0) AS contacts,coalesce(c.practices,0) AS practices,
        (coalesce(c.contacts,0)>=2 AND coalesce(c.practices,0)>=1) AS tracked
      FROM selected p LEFT JOIN counts c USING(citizen) LEFT JOIN latest l USING(citizen)
    ), matching AS (
      SELECT * FROM people WHERE CASE $11::text WHEN 'tracked' THEN tracked WHEN 'pending' THEN NOT tracked
        WHEN 'no-practice' THEN practices=0 WHEN 'ci-outdated' THEN "ciOld" ELSE true END
    ), batch AS (SELECT * FROM matching ORDER BY ${order} LIMIT $8 OFFSET $9),
    grouped AS (SELECT area, ${followTotals} FROM people GROUP BY area)
    SELECT (SELECT coalesce(json_agg(b ORDER BY ${order}),'[]') FROM batch b) AS rows,
      (SELECT count(*)::int FROM matching) AS total,
      (SELECT row_to_json(a) FROM (SELECT ${followTotals} FROM people) a) AS totals,
      (SELECT coalesce(json_agg(g ORDER BY area),'[]') FROM grouped g) AS areas
  `, [input.cnes, input.ine, period.from, period.through, input.area ?? null, input.search || null, period.asOf,
    cohortPageSize, (input.page - 1) * cohortPageSize, input.group, input.status, renewal], { timeoutMs: 10_000, signal });
  return { ...result, page: input.page, pageSize: cohortPageSize, period, source: "PEC_LOCAL" as const };
}

type DetailRow = {
  cpf: string | null; cns: string | null; ci: string | null; cdt: string | null; worker: string | null;
  ciFields: Record<string, boolean> | null; cdtFields: Record<string, boolean> | null; benefit: boolean | null;
  history: Array<{ category: string; last: string; eligible: number; records: Array<{
    id: string; day: string; ine: string; cbo: string | null; occupation: string | null; fiche: string | null;
    item: string | null; eligible: boolean; practice: boolean;
  }> }>;
};
export async function loadCohortDetail(input: z.infer<typeof cohortDetailRequest>, identifiers: boolean, care: boolean, signal?: AbortSignal) {
  await requireActiveTeam(input);
  const period = cohortPeriod(input.month, 12);
  if (!care) {
    const [person] = await queryPEC<Pick<DetailRow, "cpf" | "cns">>(`
      WITH ${currentCohort}
      SELECT CASE WHEN $4 THEN nullif(btrim(c.nu_cpf),'') END AS cpf,
        CASE WHEN $4 THEN nullif(btrim(c.nu_cns),'') END AS cns
      FROM population p JOIN public.tb_cidadao c ON c.co_seq_cidadao=p.citizen WHERE p.citizen=$3
    `, [input.cnes,input.ine,input.citizen,identifiers], { timeoutMs: 6_000, signal });
    if (!person) throw new TRPCError({ code: "NOT_FOUND", message: "Cidadão indisponível neste recorte." });
    return { ...person, period, history: null, registration: null };
  }
  const [result] = await queryPEC<DetailRow>(`
    WITH ${currentCohort}, selected AS (SELECT * FROM population WHERE citizen=$5),
    ${factIdentity("selected")}, ${contacts(true)},
    ranked AS (
      SELECT *, row_number() OVER (PARTITION BY category ORDER BY day DESC,model,id DESC) AS position,
        dense_rank() OVER (PARTITION BY category ORDER BY day,form,item,
          CASE WHEN model='visit' OR (item IS NULL AND model NOT IN ('collective','food')) THEN id END
        ) AS contact_order
      FROM facts
    ), history AS (
      SELECT category,${pecDay("max(day)")} AS last,
        count(DISTINCT contact_order) FILTER (WHERE usable AND day >= $3)::int AS eligible,
        json_agg(json_build_object('id',id::text,'day',${pecDay("day")},'ine',ine,'cbo',cbo,
          'occupation',occupation,'fiche',fiche,'item',item,'eligible',usable AND day >= $3,'practice',practice)
          ORDER BY day DESC,model,id DESC) FILTER (WHERE position<=10) AS records
      FROM ranked GROUP BY category
    )
    SELECT CASE WHEN $6 THEN nullif(btrim(c.nu_cpf),'') END AS cpf,
      CASE WHEN $6 THEN nullif(btrim(c.nu_cns),'') END AS cns,
      ${pecDay("ci.day")} AS ci,${pecDay("cdt.day")} AS cdt,ci.benefit,
      CASE WHEN w.st_registro_valido=1 THEN nullif(btrim(w.no_profissional),'') END AS worker,
      CASE WHEN ci.day IS NOT NULL THEN json_build_object('Nome',ci.name,'Nascimento',ci.birth,
        'Mãe informada ou desconhecida declarada',ci.mother,'CPF ou CNS',ci.identifier) END AS "ciFields",
      CASE WHEN cdt.day IS NOT NULL THEN json_build_object('Microárea',cdt.area,'Família vinculada',true) END AS "cdtFields",
      coalesce((SELECT json_agg(h ORDER BY category) FROM history h),'[]') AS history
    FROM selected p JOIN public.tb_cidadao c ON c.co_seq_cidadao=p.citizen
    ${ci}
    LEFT JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=ci.worker
    LEFT JOIN LATERAL (
      SELECT d.co_dim_tempo AS day, nullif(btrim(d.nu_micro_area),'') IS NOT NULL AS area
      FROM public.tb_fat_cad_dom_familia f
      JOIN public.tb_fat_cad_domiciliar d ON d.co_seq_fat_cad_domiciliar=f.co_fat_cad_domiciliar
      JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=d.co_dim_equipe AND e.nu_ine=$2
      JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=d.co_dim_unidade_saude AND u.nu_cnes=$1
      WHERE f.co_fat_cidadao_pec=ci.family AND f.st_recusa_cadastro=0 AND d.st_recusa_cadastro=0 AND f.st_mudou=0
        AND f.co_dim_tempo<=$4 AND f.co_dim_tempo_validade>=$4 AND d.co_dim_tempo<=$4 AND d.co_dim_tempo_validade>=$4
      ORDER BY d.co_dim_tempo DESC,d.co_seq_fat_cad_domiciliar DESC LIMIT 1
    ) cdt ON true
  `, [input.cnes,input.ine,period.from,period.through,input.citizen,identifiers], { timeoutMs: 6_000, signal });
  if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Cidadão indisponível neste recorte." });
  const { history, cpf, cns, ...registration } = result;
  return { cpf, cns, period, history, registration };
}
