import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { shiftApsCompetence } from "@shared/aps-competence";
import { cnesSchema } from "@shared/pec-scope";
import { apsCompetenceSchema } from "./indicators";
import { queryPEC } from "./pec-db";

type Unit = { id: string; cnes: string; name: string };
type ClassificationRow = {
  period: string;
  classification: string | null;
  label: string | null;
  total: number;
  measured: number;
  waitMinutes: number | null;
};

const urgentCareUnitsSql = `
  SELECT u.co_seq_unidade_saude::text AS id,u.nu_cnes AS cnes,u.no_unidade_saude AS name
  FROM public.tb_unidade_saude u
  JOIN public.tb_tipo_unidade_saude t ON t.co_seq_tipo_unidade_saude=u.tp_unidade_saude
  WHERE t.co_tipo_unidade_cnes::text='73' AND u.st_ativo::text IN ('1','true') AND u.nu_cnes ~ '^[0-9]{7}$'
    AND ($1::text[] IS NULL OR u.nu_cnes=ANY($1))
`;

export async function listUrgentCareUnits(allowed: string[] | null) {
  const units = await queryPEC<Unit>(`${urgentCareUnitsSql} ORDER BY name,cnes`, [allowed]);
  return units.map(({ cnes, name }) => ({ cnes, name }));
}

export const urgentCareRequest = z.object({
  cnes: cnesSchema,
  month: apsCompetenceSchema,
  view: z.enum(["dia","mes","espera","classificacao"]),
}).strict();

export async function loadUrgentCare(input: z.infer<typeof urgentCareRequest>, allowed: string[] | null) {
  const [unit] = await queryPEC<Unit>(`${urgentCareUnitsSql} AND u.nu_cnes=$2 LIMIT 1`, [allowed, input.cnes]);
  if (!unit) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Selecione um estabelecimento de pronto atendimento autorizado." });
  }
  const byMonth = input.view === "mes";
  const start = byMonth ? `${input.month.slice(0, 4)}-01-01` : `${input.month}-01`;
  const end = `${shiftApsCompetence(input.month, 1)}-01`;
  const wait = input.view === "espera";
  const consultation = wait ? `
    LEFT JOIN LATERAL (
      SELECT min(p.dt_inicio) AS started FROM public.tb_atend_prof p
      JOIN public.tb_tipo_atend_prof tp ON tp.co_tipo_atend_prof=p.tp_atend_prof
      WHERE p.co_atend=a.co_seq_atend AND coalesce(p.st_cancelado::text,'0') IN ('0','false')
        AND tp.no_tipo_atend_prof IN ('CONSULTA','CONSULTA ODONTOLÓGICA')
        AND coalesce(a.st_registro_tardio::text,'0') IN ('0','false')
    ) consult ON true` : "";
  const minutes = wait ? `CASE WHEN consult.started>=a.dt_inicio THEN extract(epoch FROM consult.started-a.dt_inicio)/60 END` : "NULL::numeric";
  const period = byMonth ? "'YYYY-MM'" : "'YYYY-MM-DD'";
  const rows = await queryPEC<ClassificationRow>(`
    WITH entries AS (
      SELECT to_char(a.dt_inicio,${period}) AS period,NULLIF(r.no_identificador,'NAO_CLASSIFICADO') AS classification,
        CASE WHEN r.no_identificador NOT IN ('NAO_CLASSIFICADO') THEN coalesce(r.no_classificacao_risco,
          CASE WHEN r.no_identificador='PEC_NAO_AGUDA' THEN 'Não aguda' END,r.no_identificador) END AS label,
        ${minutes} AS wait_minutes
      FROM public.tb_atend a
      LEFT JOIN public.tb_classificacao_risco r ON r.co_classificacao_risco=a.co_classificacao_risco
      ${consultation}
      WHERE a.co_unidade_saude=$1::bigint AND a.dt_inicio>=$2::date AND a.dt_inicio<$3::date
    )
    SELECT period,classification,label,count(*)::int AS total,
      count(wait_minutes)::int AS measured,
      avg(wait_minutes)::float AS "waitMinutes"
    FROM entries GROUP BY period,classification,label
    ORDER BY period,classification NULLS LAST
  `, [unit.id,start,end], { timeoutMs: 10_000 });
  return { rows };
}
