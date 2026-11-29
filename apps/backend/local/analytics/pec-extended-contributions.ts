import { TRPCError } from "@trpc/server";
import { firstApsCompetence, shiftApsCompetence } from "@shared/aps-competence";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";
import { competenceEnd } from "./pec-quality-source";

export type ExtendedContributionInput = PecTeamScope & {
  month: string;
  currentMonth: string;
  page: number;
  pageSize: number;
  search?: string;
  area?: string;
};

export function assessmentCompetences(month: string) {
  return [-3, -2, -1, 0].map(offset => shiftApsCompetence(month, offset)).filter(value => value >= firstApsCompetence);
}

// A fonte fornece coverage(cutoff, history_start) e nominal_contributions
// a partir dos mesmos fatos aceitos pelo agregado.
export async function loadExtendedContributions(
  input: ExtendedContributionInput,
  selection: string,
  sourceParams: unknown[],
  historyMonths: number,
) {
  const [cutoff, historyStart, closed, limit, offset, search, area] = Array.from({ length: 7 }, (_, index) => `$${sourceParams.length + index + 1}`);
  const rows = await queryPEC<{
    cutoff: string | null; covered: boolean; total: number | null;
    name: string | null; numerator: string; denominator: string;
    birth_date: string | null; mother_name: string | null; micro_area: string | null;
  }>(`
    WITH ${selection}, coverage_gate AS (
      SELECT cutoff, (cutoff >= ${cutoff} AND history_start <= ${historyStart} AND ${closed}::boolean) IS TRUE AS covered
      FROM coverage
    ), filtered AS (
      SELECT COALESCE(NULLIF(btrim(p.no_social), ''), btrim(p.no_cidadao)) AS name,
        c.citizen, c.numerator, c.denominator,
        p.dt_nascimento::date::text AS birth_date,
        nullif(btrim(p.no_mae), '') AS mother_name,
        nullif(btrim(p.nu_micro_area), '') AS micro_area
      FROM nominal_contributions c JOIN tb_cidadao p ON p.co_seq_cidadao = c.citizen
      WHERE EXISTS (SELECT 1 FROM coverage_gate WHERE covered)
        AND EXISTS (SELECT 1 FROM nominal_contributions WHERE denominator > 0)
        AND (${search}::text IS NULL OR strpos(lower(coalesce(p.no_social,'') || ' ' || coalesce(p.no_cidadao,'') || ' ' || coalesce(p.no_mae,'')), lower(${search})) > 0)
        AND (${area}::text IS NULL OR COALESCE(NULLIF(btrim(p.nu_micro_area), ''), 'unknown') = ${area})
    ), total_count AS (
      SELECT count(*)::int AS total FROM filtered
    ), page_rows AS (
      SELECT * FROM filtered ORDER BY name, citizen LIMIT ${limit} OFFSET ${offset}
    )
    SELECT coverage_gate.cutoff, coverage_gate.covered, total_count.total, page_rows.name, page_rows.numerator, page_rows.denominator,
      page_rows.birth_date, page_rows.mother_name, page_rows.micro_area
    FROM coverage_gate CROSS JOIN total_count LEFT JOIN page_rows ON true ORDER BY page_rows.name, page_rows.citizen`, [
    ...sourceParams, competenceEnd(input.month), `${shiftApsCompetence(input.month, -historyMonths)}-01`,
    input.month < input.currentMonth, input.pageSize + 1, (input.page - 1) * input.pageSize,
    input.search || null, input.area || null,
  ]);
  if (!rows[0]?.covered) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A cópia do PEC não cobre toda a janela exigida pelo indicador." });
  }

  const people = rows.flatMap(row => row.name === null ? [] : [{
    name: row.name,
    numerator: Number(row.numerator),
    denominator: Number(row.denominator),
    birthDate: row.birth_date,
    motherName: row.mother_name,
    microArea: row.micro_area,
  }]);
  return {
    sourceThrough: rows[0]?.cutoff ?? null,
    rows: people.slice(0, input.pageSize),
    page: input.page,
    total: Number(rows[0]?.total ?? 0),
    hasNextPage: input.page < 500 && people.length > input.pageSize,
  };
}
