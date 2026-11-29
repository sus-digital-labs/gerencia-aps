import { z } from "zod";
import { acsMicroareaSql } from "./acs-visits";
import { queryPEC } from "./pec-db";
import { requireActiveTeam } from "./pec-directory";
import { cohortPageSize, cohortPeriod, cohortScope, currentCohort, factIdentity, pecDay } from "./territory-cohort";

export const familyVisitRequest = cohortScope.omit({ sort: true }).extend({
  recency: z.enum(["all","recent","over30","unrecorded"]).default("all"),
  sort: z.enum(["name","birth","age","area","recent","days"]).default("name"),
});

type FamilyRow = {
  id: string; name: string | null; birth: string | null; age: number | null; area: string;
  last: string | null; days: number | null; members: number;
};
type FamilyTotals = { population: number; recent: number; over30: number; noCompleted: number };
type FamilyVisits = { rows: FamilyRow[]; total: number; totals: FamilyTotals; areas: Array<FamilyTotals & { area: string }> };
const totals = `count(*)::int AS population, count(*) FILTER (WHERE days<=30 AND last>=start)::int AS recent,
  count(*) FILTER (WHERE days>30 AND last>=start)::int AS "over30",
  count(*) FILTER (WHERE last IS NULL OR last<start)::int AS "noCompleted"`;
const orders = { name:"name",birth:"birth",age:"age",area:"area",recent:"last",days:"days" } as const;

export async function loadFamilyVisits(input: z.infer<typeof familyVisitRequest>, signal?: AbortSignal) {
  await requireActiveTeam(input);
  const period = cohortPeriod(input.month,5);
  const order = `${orders[input.sort]} ${input.descending ? "DESC" : "ASC"} NULLS LAST,id`;
  const [result] = await queryPEC<FamilyVisits>(`
    WITH ${currentCohort}, ${factIdentity("population")}, memberships AS (
      SELECT p.citizen, leader_fp.co_cidadao AS leader
      FROM population p
      JOIN LATERAL (
        SELECT CASE WHEN f.st_responsavel_familiar=1 THEN f.co_fat_cidadao_pec ELSE f.co_fat_cidadao_pec_responsvl END AS family
        FROM public.tb_fat_cad_individual f JOIN fact_people fp ON fp.fact=f.co_fat_cidadao_pec AND fp.citizen=p.citizen
        JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha AND k.nu_identificador='2'
        JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=f.co_dim_equipe AND e.nu_ine=$2
        JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=f.co_dim_unidade_saude AND u.nu_cnes=$1
        WHERE f.nu_uuid_ficha=p.ci AND f.st_recusa_cadastro=0 AND f.co_dim_tempo<=$4 AND f.co_dim_tempo_validade>=$4
        ORDER BY f.co_dim_tempo DESC,f.co_seq_fat_cad_individual DESC LIMIT 1
      ) ci ON true
      JOIN public.tb_fat_cidadao_pec leader_fp ON leader_fp.co_seq_fat_cidadao_pec=ci.family
      JOIN population leader ON leader.citizen=leader_fp.co_cidadao
    ), leaders AS (
      SELECT leader, count(*)::int AS members FROM memberships GROUP BY leader
    ), households AS (
      SELECT p.citizen AS id,p.name,p.birth,l.members,h.area
      FROM leaders l JOIN population p ON p.citizen=l.leader
      JOIN LATERAL (
        SELECT ${acsMicroareaSql("d.nu_micro_area")} AS area
        FROM public.tb_fat_cidadao_pec fp
        JOIN public.tb_fat_cad_dom_familia f ON f.co_fat_cidadao_pec=fp.co_seq_fat_cidadao_pec
        JOIN public.tb_fat_cad_domiciliar d ON d.co_seq_fat_cad_domiciliar=f.co_fat_cad_domiciliar
        JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=d.co_dim_tipo_ficha AND k.nu_identificador='3'
        JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=d.co_dim_equipe AND e.nu_ine=$2
        JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=d.co_dim_unidade_saude AND u.nu_cnes=$1
        WHERE fp.co_cidadao=l.leader AND f.st_recusa_cadastro=0 AND d.st_recusa_cadastro=0 AND f.st_mudou=0
          AND f.co_dim_tempo<=$4 AND f.co_dim_tempo_validade>=$4 AND d.co_dim_tempo<=$4 AND d.co_dim_tempo_validade>=$4
        ORDER BY d.co_dim_tempo DESC, d.co_seq_fat_cad_domiciliar DESC LIMIT 1
      ) h ON h.area <> 'FA'
      WHERE ($5::text IS NULL OR h.area=$5) AND ($6::text IS NULL OR strpos(lower(p.name),lower($6))>0)
    ), family_visits AS (
      SELECT m.leader,max(v.co_dim_tempo) AS day FROM memberships m JOIN households h ON h.id=m.leader
      JOIN fact_people fp ON fp.citizen=m.citizen
      JOIN public.tb_fat_visita_domiciliar v ON v.co_fat_cidadao_pec=fp.fact AND v.co_dim_tempo BETWEEN 19000101 AND $4
      JOIN public.tb_dim_desfecho_visita d ON d.co_seq_dim_desfecho_visita=v.co_dim_desfecho_visita AND d.nu_identificador='1'
      JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=v.co_dim_equipe AND e.nu_ine=$2
      JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=v.co_dim_unidade_saude AND u.nu_cnes=$1
      JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=v.co_dim_cbo AND c.nu_cbo IN ('515105','322255')
      GROUP BY m.leader
    ), people AS (
      SELECT h.id::text,h.name,h.birth::text,h.area,h.members,
        CASE WHEN h.birth<=$7::date THEN extract(year FROM age($7::date,h.birth))::int END AS age,
        ${pecDay("v.day")} AS last,${pecDay("$3::bigint")} AS start,
        $7::date-to_date(v.day::text,'YYYYMMDD') AS days
      FROM households h LEFT JOIN family_visits v ON v.leader=h.id
    ), matching AS (
      SELECT * FROM people WHERE CASE $8::text WHEN 'recent' THEN days<=30 AND last>=start
        WHEN 'over30' THEN days>30 AND last>=start WHEN 'unrecorded' THEN last IS NULL OR last<start ELSE true END
    ), batch AS (
      SELECT id,name,birth,age,area,last,days,members FROM matching ORDER BY ${order} LIMIT $9 OFFSET $10
    ), grouped AS (SELECT area,${totals} FROM people GROUP BY area)
    SELECT (SELECT coalesce(json_agg(b ORDER BY ${order}),'[]') FROM batch b) AS rows,
      (SELECT count(*)::int FROM matching) AS total,
      (SELECT row_to_json(x) FROM (SELECT ${totals} FROM people) x) AS totals,
      (SELECT coalesce(json_agg(g ORDER BY area),'[]') FROM grouped g) AS areas
  `, [input.cnes,input.ine,period.from,period.through,input.area ?? null,input.search || null,period.asOf,
    input.recency,cohortPageSize,(input.page-1)*cohortPageSize], { timeoutMs: 6_000, signal });
  return { ...result,period,page:input.page,pageSize:cohortPageSize,source:"PEC_LOCAL" as const };
}
