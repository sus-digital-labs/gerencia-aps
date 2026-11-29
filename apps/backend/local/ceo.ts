import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { shiftApsCompetence } from "@shared/aps-competence";
import type { CeoRow } from "@shared/ceo";
import { cnesSchema } from "@shared/pec-scope";
import { apsCompetenceSchema } from "./indicators";
import { queryPEC } from "./pec-db";

type Unit = { id: string; cnes: string; name: string };

// Centro de especialidade (tipo CNES 36) com lotação de cirurgião-dentista (família CBO 2232).
// A habilitação CEO e o número de cadeiras ficam no SCNES e não são replicados no PEC.
const ceoUnitsSql = `
  SELECT u.co_seq_unidade_saude::text AS id,u.nu_cnes AS cnes,u.no_unidade_saude AS name
  FROM public.tb_unidade_saude u
  JOIN public.tb_tipo_unidade_saude t ON t.co_seq_tipo_unidade_saude=u.tp_unidade_saude
  WHERE t.co_tipo_unidade_cnes::text='36' AND u.st_ativo::text IN ('1','true') AND u.nu_cnes ~ '^[0-9]{7}$'
    AND ($1::text[] IS NULL OR u.nu_cnes=ANY($1))
    AND EXISTS (
      SELECT 1 FROM public.tb_lotacao l JOIN public.tb_cbo c ON c.co_cbo=l.co_cbo
      WHERE l.co_unidade_saude=u.co_seq_unidade_saude AND c.co_cbo_2002 LIKE '2232%'
    )
`;

export async function listCeoUnits(allowed: string[] | null) {
  const units = await queryPEC<Unit>(`${ceoUnitsSql} ORDER BY name,cnes`, [allowed]);
  return units.map(({ cnes, name }) => ({ cnes, name }));
}

export const ceoRequest = z.object({ cnes: cnesSchema, month: apsCompetenceSchema }).strict();

export async function loadCeoProduction(input: z.infer<typeof ceoRequest>, allowed: string[] | null) {
  const [unit] = await queryPEC<Unit>(`${ceoUnitsSql} AND u.nu_cnes=$2 LIMIT 1`, [allowed, input.cnes]);
  if (!unit) throw new TRPCError({ code: "FORBIDDEN", message: "Selecione um CEO autorizado para seus relatórios." });
  const start = Number(`${input.month.replace("-", "")}01`);
  const end = Number(`${shiftApsCompetence(input.month, 1).replace("-", "")}01`);
  const rows = await queryPEC<CeoRow>(`
    WITH units AS (SELECT co_seq_dim_unidade_saude AS id FROM public.tb_dim_unidade_saude WHERE nu_cnes=$1),
    items AS (
      SELECT f.co_dim_procedimento AS procedure,f.co_dim_cbo_1 AS cbo,f.co_dim_profissional_1 AS professional,
        (a.st_paciente_necessidades_espec=1) AS special_needs,f.qt_procedimentos AS quantity
      FROM public.tb_fat_atend_odonto_proced f
      LEFT JOIN public.tb_fat_atendimento_odonto a ON a.co_seq_fat_atd_odnt=f.co_fat_atd_odnt
      WHERE f.co_dim_unidade_saude_1 IN (SELECT id FROM units) AND f.co_dim_tempo>=$2 AND f.co_dim_tempo<$3
        AND f.qt_procedimentos>0
      UNION ALL
      SELECT f.co_dim_procedimento,f.co_dim_cbo,f.co_dim_profissional,NULL::boolean,1
      FROM public.tb_fat_proced_atend_proced f
      WHERE f.co_dim_unidade_saude IN (SELECT id FROM units) AND f.co_dim_tempo>=$2 AND f.co_dim_tempo<$3
    )
    SELECT p.co_proced AS code,max(p.ds_proced) AS name,c.nu_cbo AS cbo,max(c.no_cbo) AS "cboName",
      max(w.no_profissional) AS professional,i.special_needs AS "specialNeeds",sum(i.quantity)::int AS quantity
    FROM items i
    JOIN public.tb_dim_procedimento p ON p.co_seq_dim_procedimento=i.procedure AND p.co_proced ~ '^[0-9]{10}$'
    LEFT JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=i.cbo
    LEFT JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=i.professional
    GROUP BY p.co_proced,c.nu_cbo,i.professional,i.special_needs
    ORDER BY p.co_proced,c.nu_cbo,professional NULLS LAST
  `, [unit.cnes, start, end], { timeoutMs: 10_000 });
  return { unit: { cnes: unit.cnes, name: unit.name }, rows };
}
