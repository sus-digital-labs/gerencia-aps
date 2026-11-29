import { TRPCError } from "@trpc/server";
import { shiftApsCompetence } from "@shared/aps-competence";
import { buildNominalPracticeItems, type PracticeStatus } from "@shared/indicator-practices";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";
import { competenceEnd } from "./pec-quality-source";
import { chronicCareNominalQuery, chronicCareQuery } from "./pec-chronic-evidence";
import { chronicSigtapCodes } from "./pec-chronic-facts";
import { SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE, sigtapCompatibilityParameter } from "./pec-preventive-sigtap";
import { chronicCareCriteria, chronicCareFirstSupportedMonth, chronicCareScore, type ChronicCareCode, type ChronicPractice,
  type ChronicPracticeEvidence } from "./pec-chronic-rules";

export { chronicCareCodes, chronicCareSources, type ChronicCareCode } from "./pec-chronic-rules";

const sigtapCompatibility = sigtapCompatibilityParameter(chronicSigtapCodes);

type Observation = Record<ChronicPractice, number | null> & {
  month: string | null;
  code: ChronicCareCode | null;
  cutoff: string | null;
  attendanceHistoryStarts: string | null;
  vaccinationCutoff: string | null;
  installedSigtapMonths: string[];
  teamType: string | null;
  eligible: number | null;
  identityExcluded: number | null;
  conditionUnverified: number | null;
};

type Publication = {
  criteria: ChronicPracticeEvidence[];
  evidence?: {
    observedEligiblePeople: number | null;
    unverifiedConditions: number | null;
    excludedIdentities: number | null;
  };
} & (
  | { status: "READY"; numerator: number; denominator: number; value: number; unit: "percent";
    excludedRecords: number; limitation: string }
  | { status: "NO_DATA" | "MISSING_REQUIRED_CRITERIA" | "BLOCKED_BY_DATA_CONTRACT"; reason: string }
);

function observed(count?: number | null) {
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function publication(code: ChronicCareCode, month: string, currentMonth: string, coverage?: Observation,
  observation?: Observation): Publication {
  const criteria = chronicCareCriteria[code].map(practice => ({
    ...practice,
    observedPeople: observed(observation?.[practice.id]),
  }));
  const evidence = observation ? {
    observedEligiblePeople: observed(observation.eligible),
    unverifiedConditions: observed(observation.conditionUnverified),
    excludedIdentities: observed(observation.identityExcluded),
  } : undefined;
  const cutoff = coverage?.cutoff;
  if (!cutoff || month > cutoff.slice(0, 7)) {
    return { status: "NO_DATA", reason: "Os registros do PEC local não alcançam esta competência.", criteria };
  }
  if (month === currentMonth || cutoff < competenceEnd(month)) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "O recorte da cópia não cobre uma competência encerrada.", criteria };
  }
  if (month < chronicCareFirstSupportedMonth) {
    return { status: "BLOCKED_BY_DATA_CONTRACT", reason: "A pontuação desta competência exige a versão histórica da ficha metodológica.", criteria, evidence };
  }
  const teamType = coverage?.teamType;
  if (teamType !== "70" && teamType !== "76") {
    return { status: "BLOCKED_BY_DATA_CONTRACT", reason: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local.", criteria, evidence };
  }
  if (!coverage?.attendanceHistoryStarts || coverage.attendanceHistoryStarts > `${shiftApsCompetence(month, -11)}-01`) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "O histórico local de atendimentos não cobre a janela de 12 meses.", criteria, evidence };
  }
  const catalogCovered = Array.from({ length: 12 }, (_, index) => shiftApsCompetence(month, -index).replace("-", ""))
    .every(key => (key >= SIGTAP_FIRST_COMPETENCE && key <= SIGTAP_LAST_COMPETENCE) || coverage.installedSigtapMonths.includes(key));
  if (!catalogCovered) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "A série de competências SIGTAP no PEC está incompleta.", criteria, evidence };
  }
  if (code === "C6" && (!coverage?.vaccinationCutoff || coverage.vaccinationCutoff < competenceEnd(month))) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "Os registros locais de vacinação não cobrem a competência encerrada.", criteria, evidence };
  }
  const eligible = evidence?.observedEligiblePeople;
  if (eligible === 0) {
    return evidence?.unverifiedConditions
      ? { status: "MISSING_REQUIRED_CRITERIA", reason: "Há condições registradas sem situação ativa local comprovada.", criteria, evidence }
      : { status: "NO_DATA", reason: "Nenhuma pessoa elegível foi identificada no recorte validado do PEC local.", criteria, evidence };
  }
  const result = observation && eligible ? chronicCareScore(code, eligible, observation, teamType) : null;
  if (!result) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "Os agregados do PEC não sustentam a pontuação das práticas.", criteria, evidence };
  }
  const restriction = code === "C6"
    ? "Inclui doses de influenza disponíveis no PEC; a consolidação nacional usa também a RNDS e a população oficial."
    : "Calculada sobre condições ativas comprovadas no histórico da cópia; a consolidação nacional usa os registros do Siaps e do CadSUS.";
  return {
    ...result, status: "READY", criteria, evidence, excludedRecords: evidence?.excludedIdentities ?? 0,
    limitation: `Apuração da cópia local do PEC. ${restriction}`,
  };
}

export async function loadPecChronicCare(scope: PecTeamScope, firstMonth: string, lastMonth: string, currentMonth: string) {
  const rows = await queryPEC<Observation>(chronicCareQuery, [
    scope.cnes, scope.ine, `${firstMonth}-01`, `${lastMonth}-01`, `${currentMonth}-01`,
    sigtapCompatibility, SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE,
  ]);
  const sourceThrough = rows[0]?.cutoff ?? null;
  const byMonth = new Map<string, Record<ChronicCareCode, Publication>>();
  for (let month = firstMonth; month <= lastMonth; month = shiftApsCompetence(month, 1)) {
    const monthly = rows.filter(row => row.month === month);
    const entry = (code: ChronicCareCode) => publication(code, month, currentMonth, rows[0], monthly.find(row => row.code === code));
    byMonth.set(month, { C4: entry("C4"), C5: entry("C5"), C6: entry("C6") });
  }
  return { sourceThrough, byMonth };
}

type ChronicNominalRow = {
  cutoff: string | null;
  attendanceHistoryStarts: string | null;
  vaccinationCutoff: string | null;
  installedSigtapMonths: string[] | null;
  teamType: string | null;
  unfiltered_eligible: number | null;
  unverified_count: number | null;
  total: number | null;
  person: string | null;
  name: string | null;
  birth_date: string | null;
  mother_name: string | null;
  micro_area: string | null;
  points: number | null;
  consultation: boolean | null;
  pressure: boolean | null;
  anthropometry: boolean | null;
  visits: boolean | null;
  hemoglobin: boolean | null;
  feet: boolean | null;
  influenza: boolean | null;
};

export async function loadChronicContributions(input: PecTeamScope & {
  code: ChronicCareCode;
  month: string;
  page: number;
  pageSize: number;
  currentMonth: string;
  contribution?: "counted" | "pending";
  search?: string;
  area?: string;
  practice?: string;
}) {
  if (input.month < chronicCareFirstSupportedMonth) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A lista nominal deste indicador está disponível a partir de 2025-10." });
  }
  const missingSigtapMonths = Array.from({ length: 12 }, (_, index) => shiftApsCompetence(input.month, -index).replace("-", ""))
    .filter(key => key < SIGTAP_FIRST_COMPETENCE || key > SIGTAP_LAST_COMPETENCE);
  const rows = await queryPEC<ChronicNominalRow>(chronicCareNominalQuery, [
    input.cnes,
    input.ine,
    `${input.month}-01`,
    `${input.month}-01`,
    `${input.currentMonth}-01`,
    sigtapCompatibility,
    SIGTAP_FIRST_COMPETENCE,
    SIGTAP_LAST_COMPETENCE,
    input.code,
    input.pageSize + 1,
    (input.page - 1) * input.pageSize,
    input.search || null,
    input.area || null,
    input.contribution || null,
    input.practice || null,
    missingSigtapMonths.length > 0,
  ]);
  const cov = rows[0];
  const cutoff = cov?.cutoff ?? null;
  const end = competenceEnd(input.month);
  if (!cutoff || input.month > cutoff.slice(0, 7) || cutoff < end || input.month >= input.currentMonth) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O recorte da cópia não cobre toda a competência encerrada." });
  }
  if (cov?.teamType !== "70" && cov?.teamType !== "76") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local." });
  }
  if (!cov.attendanceHistoryStarts || cov.attendanceHistoryStarts > `${shiftApsCompetence(input.month, -11)}-01`) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O histórico local de atendimentos não cobre a janela de 12 meses." });
  }
  const installedSigtap = cov.installedSigtapMonths ?? [];
  if (missingSigtapMonths.some(key => !installedSigtap.includes(key))) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A série de competências SIGTAP no PEC está incompleta." });
  }
  if (input.code === "C6" && (!cov.vaccinationCutoff || cov.vaccinationCutoff < end)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Os registros locais de vacinação não cobrem a competência encerrada." });
  }
  if ((cov.unfiltered_eligible ?? 0) === 0 && (cov.unverified_count ?? 0) > 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Há condições registradas sem situação ativa local comprovada." });
  }
  const teamType = cov.teamType;
  const isEap = teamType === "76";
  const people = rows.flatMap(row => {
    if (row.name === null) return [];
    const statuses: Record<string, PracticeStatus> = {};
    for (const practice of chronicCareCriteria[input.code]) {
      const flag = row[practice.id as keyof ChronicNominalRow];
      statuses[practice.id] = flag ? "met" : "pending";
    }
    return [{
      ...(row.person ? { person: String(row.person) } : {}),
      name: row.name,
      birthDate: row.birth_date,
      motherName: row.mother_name,
      microArea: row.micro_area,
      numerator: row.points ?? 0,
      denominator: 100,
      practices: buildNominalPracticeItems(input.code, statuses, { isEap }),
    }];
  });
  return {
    rows: people.slice(0, input.pageSize),
    total: cov?.total ?? 0,
    page: input.page,
    hasNextPage: input.page < 500 && people.length > input.pageSize,
    sourceThrough: cutoff,
    teamType,
    eapAutoCredit: isEap,
  };
}
