import { TRPCError } from "@trpc/server";
import { shiftApsCompetence } from "@shared/aps-competence";
import { buildNominalPracticeItems, type PracticeStatus } from "@shared/indicator-practices";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";
import { preventiveCareNominalSql, preventiveCareSql, preventiveSigtapCodes } from "./pec-preventive-care-sql";
import { competenceEnd } from "./pec-quality-source";
import { preventivePractices, preventiveScore, type PreventivePractice, type PracticeCounts } from "./pec-preventive-score";
import { SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE, sigtapCompatibilityParameter } from "./pec-preventive-sigtap";

export { preventivePractices } from "./pec-preventive-score";

// Processo SEI 25000.137969/2025-22. Esta ficha revoga o documento 0049702875.
export const preventiveCareSource = {
  document: "0054641718",
  previousDocument: "0049702875",
  url: "https://www.gov.br/saude/pt-br/composicao/saps/publicacoes/fichas-tecnicas/equipe-de-atencao-primaria-e-saude-da-familia/nota-metodologica-c7-cuidado-da-mulher-na-prevencao-do-cancer/@@download/file",
};

type PreventiveStatus = "BLOCKED_BY_DATA_CONTRACT" | "MISSING_REQUIRED_CRITERIA" | "NO_DATA";

type PracticeEvidence = PracticeCounts & {
  peopleWithIncompleteEvidence: number;
  missingSigtapEvidence: number;
};

type PracticeResult = {
  sourceThrough: string | null;
  localEvidence?: PracticeEvidence;
  emptyCohort?: boolean;
} & ({ status: "READY" } | { status: PreventiveStatus; reason: string });

export type PreventiveCareResult = {
  practices: Partial<Record<PreventivePractice, PracticeResult>>;
  evidence: { label: string; value: number }[];
} & (
  | { status: "READY"; numerator: number; denominator: number; value: number; unit: "percent";
    excludedRecords: number; limitation: string }
  | { status: PreventiveStatus; reason: string }
);

type PreventiveRow = {
  month: string;
  practice: PreventivePractice;
  individual_cutoff: string | null;
  procedure_cutoff: string | null;
  vaccine_cutoff: string | null;
  history_start: string | null;
  team_qualified: boolean;
  linked_people: string;
  people_with_evidence: string;
  incomplete_evidence: string;
  missing_sigtap_evidence: string;
};

function earliest(...cutoffs: (string | null)[]) {
  return cutoffs.every(cutoff => cutoff !== null) ? cutoffs.filter(cutoff => cutoff !== null).sort()[0] ?? null : null;
}

const sigtapCompatibility = sigtapCompatibilityParameter(preventiveSigtapCodes);
// Primeira competência mensal inteira após a publicação da ficha arquivada.
// O rodapé da revisão situa a inclusão do exame molecular em janeiro/2026.
const preventiveFirstSupportedMonth = "2025-10";

function evaluatePractice(row: PreventiveRow, currentMonth: string): PracticeResult {
  const { month, practice } = row;
  const sourceThrough = practice === "B" ? row.vaccine_cutoff
    : practice === "C" ? row.individual_cutoff : earliest(row.individual_cutoff, row.procedure_cutoff);
  if (!sourceThrough || month > sourceThrough.slice(0, 7)) {
    return { status: "NO_DATA", reason: "A fonte local desta prática não alcança a competência.", sourceThrough };
  }
  if (month === currentMonth || sourceThrough < competenceEnd(month) || !row.history_start || row.history_start > `${month}-01`) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "O corte da fonte ou o histórico do cadastro não cobre a competência.", sourceThrough };
  }
  if (!row.team_qualified) {
    return { status: "BLOCKED_BY_DATA_CONTRACT", reason: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local.", sourceThrough };
  }
  const linkedPeople = Number(row.linked_people);
  if (!linkedPeople) {
    return { status: "NO_DATA", reason: "Sem coorte identificada no histórico do cadastro local para a prática.", sourceThrough, emptyCohort: true };
  }
  const localEvidence: PracticeEvidence = {
    linkedPeople,
    peopleWithEvidence: Number(row.people_with_evidence),
    peopleWithIncompleteEvidence: Number(row.incomplete_evidence),
    missingSigtapEvidence: Number(row.missing_sigtap_evidence),
  };
  if (localEvidence.missingSigtapEvidence > 0) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "Falta a compatibilidade SIGTAP/CBO de exames no recorte.", sourceThrough, localEvidence };
  }
  return { status: "READY", sourceThrough, localEvidence };
}

export async function loadPecPreventiveCare(
  scope: PecTeamScope, firstMonth: string, lastMonth: string, currentMonth: string,
) {
  const months = [];
  for (let month = firstMonth; month <= lastMonth; month = shiftApsCompetence(month, 1)) months.push(month);
  const nextMonth = shiftApsCompetence(currentMonth, 1);
  const rows = await queryPEC<PreventiveRow>(preventiveCareSql, [
    months, months.map(month => `${shiftApsCompetence(month, 1)}-01`),
    scope.cnes, scope.ine, Number(nextMonth.replace("-", "")) * 100 + 1,
    sigtapCompatibility, SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE,
  ]);
  const byMonth = new Map<string, PreventiveCareResult>();
  for (const month of months) {
    const practices: PreventiveCareResult["practices"] = {};
    const evidence: PreventiveCareResult["evidence"] = [];
    const counts: Partial<Record<PreventivePractice, PracticeCounts>> = {};
    let excludedRecords = 0;
    for (const row of rows.filter(item => item.month === month)) {
      const result = evaluatePractice(row, currentMonth);
      practices[row.practice] = result;
      if (result.status === "NO_DATA" && result.emptyCohort) {
        counts[row.practice] = { linkedPeople: 0, peopleWithEvidence: 0 };
      }
      if (!result.localEvidence) continue;
      if (result.status === "READY") counts[row.practice] = result.localEvidence;
      const { label } = preventivePractices[row.practice];
      evidence.push(
        { label: `${label} · pessoas com cadastro local elegível`, value: result.localEvidence.linkedPeople },
        { label: `${label} · pessoas com evidência qualificada no PEC`, value: result.localEvidence.peopleWithEvidence },
      );
      if (result.localEvidence.peopleWithIncompleteEvidence > 0) {
        excludedRecords += result.localEvidence.peopleWithIncompleteEvidence;
        evidence.push({
          label: `${label} · pessoas com registro local pendente de qualificação`,
          value: result.localEvidence.peopleWithIncompleteEvidence,
        });
      }
      if (result.localEvidence.missingSigtapEvidence > 0) {
        evidence.push({ label: `${label} · pessoas com exame sem mapa de competência`, value: result.localEvidence.missingSigtapEvidence });
      }
    }
    if (month < preventiveFirstSupportedMonth) {
      byMonth.set(month, { status: "BLOCKED_BY_DATA_CONTRACT", reason: "A pontuação desta competência exige a versão histórica da ficha metodológica.", practices, evidence });
      continue;
    }
    const score = preventiveScore(counts);
    if (score) {
      byMonth.set(month, {
        ...score, status: "READY", practices, evidence, excludedRecords,
        limitation: "Apuração da cópia local do PEC. O resultado soma as quatro proporções ponderadas, cada uma com sua população elegível. A consolidação nacional incorpora Siaps, CadSUS e RNDS.",
      });
      continue;
    }
    const results = Object.entries(practices);
    const pending = results.filter(([, result]) => result.status !== "READY");
    const reason = pending.map(([practice, result]) => `${practice}: ${"reason" in result ? result.reason : "Cobertura pendente."}`).join(" ");
    const status: PreventiveStatus = pending.some(([, result]) => result.status === "BLOCKED_BY_DATA_CONTRACT")
      ? "BLOCKED_BY_DATA_CONTRACT"
      : results.some(([, result]) => result.status !== "NO_DATA") ? "MISSING_REQUIRED_CRITERIA" : "NO_DATA";
    byMonth.set(month, { status, reason: reason || "Sem cobertura local para as práticas de C7 nesta competência.", practices, evidence });
  }
  const range = rows[0];
  const sourceThrough = range ? earliest(range.individual_cutoff, range.procedure_cutoff, range.vaccine_cutoff) : null;
  return { byMonth, sourceThrough };
}

type PreventiveNominalRow = {
  individual_cutoff: string | null;
  procedure_cutoff: string | null;
  vaccine_cutoff: string | null;
  history_start: string | null;
  team_qualified: boolean | null;
  total_a: number | null;
  met_a: number | null;
  missing_sigtap_a: number | null;
  total_b: number | null;
  met_b: number | null;
  missing_sigtap_b: number | null;
  total_c: number | null;
  met_c: number | null;
  missing_sigtap_c: number | null;
  total_d: number | null;
  met_d: number | null;
  missing_sigtap_d: number | null;
  total: number | null;
  person: string | null;
  name: string | null;
  birth_date: string | null;
  mother_name: string | null;
  micro_area: string | null;
  status_a: PracticeStatus | null;
  status_b: PracticeStatus | null;
  status_c: PracticeStatus | null;
  status_d: PracticeStatus | null;
  met_count: number | null;
  applicable_count: number | null;
};

export async function loadPreventiveContributions(input: PecTeamScope & {
  month: string;
  page: number;
  pageSize: number;
  currentMonth: string;
  contribution?: "counted" | "pending";
  search?: string;
  area?: string;
  practice?: string;
}) {
  if (input.month < preventiveFirstSupportedMonth) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A lista nominal de C7 está disponível a partir de 2025-10." });
  }
  const nextMonth = shiftApsCompetence(input.currentMonth, 1);
  const rows = await queryPEC<PreventiveNominalRow>(preventiveCareNominalSql, [
    [input.month],
    [`${shiftApsCompetence(input.month, 1)}-01`],
    input.cnes,
    input.ine,
    Number(nextMonth.replace("-", "")) * 100 + 1,
    sigtapCompatibility,
    SIGTAP_FIRST_COMPETENCE,
    SIGTAP_LAST_COMPETENCE,
    input.pageSize + 1,
    (input.page - 1) * input.pageSize,
    input.search || null,
    input.area || null,
    input.contribution || null,
    input.practice || null,
  ]);
  const range = rows[0];
  const sourceThrough = !range
    ? null
    : input.practice === "B"
      ? range.vaccine_cutoff
      : input.practice === "C"
        ? range.individual_cutoff
        : input.practice === "A" || input.practice === "D"
          ? earliest(range.individual_cutoff, range.procedure_cutoff)
          : earliest(range.individual_cutoff, range.procedure_cutoff, range.vaccine_cutoff);

  const end = competenceEnd(input.month);
  if (!range || !range.team_qualified) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local." });
  }
  if (!sourceThrough || input.month > sourceThrough.slice(0, 7) || sourceThrough < end || input.month >= input.currentMonth) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O recorte da cópia não cobre toda a competência encerrada." });
  }
  if (!range.history_start || range.history_start > `${input.month}-01`) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O histórico do cadastro local não cobre o início da competência." });
  }
  const missingSigtap = input.practice === "A"
    ? Number(range.missing_sigtap_a ?? 0)
    : input.practice === "D"
      ? Number(range.missing_sigtap_d ?? 0)
      : input.practice === "B" || input.practice === "C"
        ? 0
        : Number(range.missing_sigtap_a ?? 0) + Number(range.missing_sigtap_d ?? 0);
  if (missingSigtap > 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Falta a compatibilidade SIGTAP/CBO de exames no recorte." });
  }

  const people = rows.flatMap(row => {
    if (row.name === null) return [];
    const practices = buildNominalPracticeItems("C7", {
      A: row.status_a ?? "not_applicable",
      B: row.status_b ?? "not_applicable",
      C: row.status_c ?? "not_applicable",
      D: row.status_d ?? "not_applicable",
    });
    return [{
      ...(row.person ? { person: String(row.person) } : {}),
      name: row.name,
      birthDate: row.birth_date,
      motherName: row.mother_name,
      microArea: row.micro_area,
      numerator: row.met_count ?? 0,
      denominator: row.applicable_count ?? 0,
      practices,
    }];
  });
  return {
    rows: people.slice(0, input.pageSize),
    total: range?.total ?? 0,
    page: input.page,
    hasNextPage: input.page < 500 && people.length > input.pageSize,
    sourceThrough,
    practiceSummary: {
      A: { weight: preventivePractices.A.weight, eligible: Number(range.total_a ?? 0), met: Number(range.met_a ?? 0) },
      B: { weight: preventivePractices.B.weight, eligible: Number(range.total_b ?? 0), met: Number(range.met_b ?? 0) },
      C: { weight: preventivePractices.C.weight, eligible: Number(range.total_c ?? 0), met: Number(range.met_c ?? 0) },
      D: { weight: preventivePractices.D.weight, eligible: Number(range.total_d ?? 0), met: Number(range.met_d ?? 0) },
    },
  };
}
