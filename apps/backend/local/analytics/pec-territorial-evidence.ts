import { shiftApsCompetence } from "@shared/aps-competence";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";
import { pecLocalPerson } from "./pec-identity-sql";
import { competenceEnd } from "./pec-quality-source";

type TerritorialEvidenceCode = "CVAT1" | "CVAT2" | "CVAT4";
const dateKey = (month: string) => Number(month.replace("-", "")) * 100 + 1;

const evidenceSql = `WITH periods AS (
    SELECT month, first_key, end_key, to_date(end_key::text, 'YYYYMMDD') AS end_date
    FROM unnest($1::text[], $2::bigint[], $3::bigint[]) AS planned(month, first_key, end_key)
  ), candidates AS (
    SELECT DISTINCT co_cidadao FROM ta_cidadao_vinculacao_equipe
    WHERE nu_cnes = $4 AND nu_ine = $5
  ), latest AS (
    SELECT DISTINCT ON (p.month, h.co_cidadao) p.*, h.co_cidadao, h.co_unico_cadastro_individual, h.nu_cnes, h.nu_ine,
      h.st_saida_cadastro_obito, h.st_saida_cadastro_territorio, h.st_usar_cadastro_individual, h.co_tipo_auditoria
    FROM candidates c JOIN ta_cidadao_vinculacao_equipe h ON h.co_cidadao = c.co_cidadao
    JOIN periods p ON h.dt_auditoria < p.end_date::timestamp
      AND h.dt_atualizacao_cadastro < (p.end_date::timestamp AT TIME ZONE 'America/Bahia')
    ORDER BY p.month, h.co_cidadao, h.dt_auditoria DESC, h.co_seq_tacidadaovinculacaoequp DESC
  ), individual_forms AS (
    SELECT h.month, h.first_key, h.end_key, h.end_date, p.dt_nascimento,
      ${pecLocalPerson("p")} AS identity,
      CASE WHEN f.st_responsavel_familiar = 1 THEN f.co_fat_cidadao_pec ELSE f.co_fat_cidadao_pec_responsvl END AS family_leader
    FROM latest h JOIN tb_cidadao p ON p.co_seq_cidadao = h.co_cidadao
    JOIN tb_fat_cad_individual f ON f.nu_uuid_ficha = h.co_unico_cadastro_individual
      AND f.co_dim_tempo >= h.first_key AND f.co_dim_tempo < h.end_key AND f.co_dim_tempo_validade >= h.end_key
    JOIN tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha = f.co_dim_tipo_ficha AND k.nu_identificador = '2'
    JOIN tb_fat_cidadao_pec cp ON cp.co_seq_fat_cidadao_pec = f.co_fat_cidadao_pec AND cp.co_cidadao = h.co_cidadao
    JOIN tb_dim_equipe e ON e.co_seq_dim_equipe = f.co_dim_equipe AND e.nu_ine = h.nu_ine
    JOIN tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude = f.co_dim_unidade_saude AND u.nu_cnes = h.nu_cnes
    WHERE h.nu_cnes = $4 AND h.nu_ine = $5 AND h.co_tipo_auditoria IN ('I','U')
      AND h.st_saida_cadastro_obito = 0 AND h.st_saida_cadastro_territorio = 0 AND h.st_usar_cadastro_individual = 1
      AND f.st_recusa_cadastro = 0 AND coalesce(upper(btrim(f.nu_micro_area)), '') <> 'FA'
      AND p.dt_nascimento = f.dt_nascimento AND p.dt_nascimento < h.end_date
      AND (p.dt_obito IS NULL AND p.st_faleceu = 0 OR p.dt_obito >= h.end_date)
  ), households AS (
    SELECT DISTINCT p.month, f.co_fat_cidadao_pec AS family_leader
    FROM periods p JOIN tb_fat_cad_domiciliar d ON d.co_dim_tempo >= p.first_key
      AND d.co_dim_tempo < p.end_key AND d.co_dim_tempo_validade >= p.end_key
    JOIN tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha = d.co_dim_tipo_ficha AND k.nu_identificador = '3'
    JOIN tb_dim_equipe e ON e.co_seq_dim_equipe = d.co_dim_equipe AND e.nu_ine = $5
    JOIN tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude = d.co_dim_unidade_saude AND u.nu_cnes = $4
    JOIN tb_fat_cad_dom_familia f ON d.co_seq_fat_cad_domiciliar = f.co_fat_cad_domiciliar
      AND f.co_dim_tempo >= p.first_key AND f.co_dim_tempo < p.end_key AND f.co_dim_tempo_validade >= p.end_key
    WHERE f.st_recusa_cadastro = 0 AND d.st_recusa_cadastro = 0
      AND f.st_mudou = 0 AND coalesce(upper(btrim(d.nu_micro_area)), '') <> 'FA'
  ), local_evidence AS (
    SELECT i.month,i.identity, h.family_leader IS NOT NULL AS household,
      i.dt_nascimento > (i.end_date - 1) - interval '5 years' AS child,
      i.dt_nascimento <= (i.end_date - 1) - interval '60 years' AS older
    FROM individual_forms i LEFT JOIN households h ON h.family_leader = i.family_leader AND h.month = i.month
    WHERE i.identity IS NOT NULL
  ), monthly AS (
    SELECT month, count(DISTINCT identity) AS individual,
      count(DISTINCT identity) FILTER (WHERE household) AS household,
      count(DISTINCT identity) FILTER (WHERE child) AS children,
      count(DISTINCT identity) FILTER (WHERE older) AS older
    FROM local_evidence GROUP BY month
  ), coverage AS (
    SELECT (SELECT max(co_dim_tempo) FROM tb_fat_cad_individual WHERE co_dim_tempo < $6) AS individual,
      (SELECT max(co_dim_tempo) FROM tb_fat_cad_dom_familia WHERE co_dim_tempo < $6) AS household
  )
  SELECT p.month, to_char(to_date(c.individual::text,'YYYYMMDD'), 'YYYY-MM-DD') AS individual_through,
    to_char(to_date(c.household::text,'YYYYMMDD'), 'YYYY-MM-DD') AS household_through,
    coalesce(m.individual, 0)::bigint AS individual, coalesce(m.household, 0)::bigint AS household,
    coalesce(m.children, 0)::bigint AS children, coalesce(m.older, 0)::bigint AS older
  FROM periods p CROSS JOIN coverage c LEFT JOIN monthly m ON m.month = p.month`;

type EvidenceItem = { label: string; value: number };

export async function loadPecTerritorialEvidence(scope: PecTeamScope, months: string[], currentMonth: string) {
  const rows = await queryPEC<{ month: string; individual_through: string | null; household_through: string | null;
    individual: string; household: string; children: string; older: string }>(evidenceSql, [
    months, months.map(month => dateKey(shiftApsCompetence(month, -23))),
    months.map(month => dateKey(shiftApsCompetence(month, 1))), scope.cnes, scope.ine, dateKey(shiftApsCompetence(currentMonth, 1)),
  ]);
  const result = new Map<string, Partial<Record<TerritorialEvidenceCode, EvidenceItem[]>>>();
  for (const row of rows) {
    if (!row.individual_through || row.month >= currentMonth || row.individual_through < competenceEnd(row.month)) continue;
    const evidence: Partial<Record<TerritorialEvidenceCode, EvidenceItem[]>> = {
      CVAT1: [{ label: "Cadastros individuais locais no recorte de 24 meses", value: Number(row.individual) }],
      CVAT4: [
        { label: "Crianças com menos de 5 anos nos cadastros identificados", value: Number(row.children) },
        { label: "Pessoas com 60 anos ou mais nos cadastros identificados", value: Number(row.older) },
      ],
    };
    if (row.household_through && row.household_through >= competenceEnd(row.month)) {
      evidence.CVAT2 = [{ label: "Pessoas com cadastro individual e domiciliar identificados", value: Number(row.household) }];
    }
    result.set(row.month, evidence);
  }
  return result;
}
