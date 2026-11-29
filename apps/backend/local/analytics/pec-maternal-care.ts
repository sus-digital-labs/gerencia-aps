import { TRPCError } from "@trpc/server";
import { shiftApsCompetence } from "@shared/aps-competence";
import { buildNominalPracticeItems, type PracticeStatus } from "@shared/indicator-practices";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";
import { childCareNominalQuery, childCareQuery } from "./pec-maternal-child";
import { pregnancyCareNominalQuery, pregnancyCareQuery } from "./pec-maternal-pregnancy";
import { competenceEnd } from "./pec-quality-source";

const source = "https://www.gov.br/saude/pt-br/composicao/saps/publicacoes/fichas-tecnicas/equipe-de-atencao-primaria-e-saude-da-familia";
export const maternalCareCodes = ["C2", "C3"] as const;
export type MaternalCareCode = (typeof maternalCareCodes)[number];

export const maternalCareRules = {
  C2: {
    document: "0054824593",
    url: `${source}/nota-metodologica-c2-cuidado-no-desenvolvimento-infantil/@@download/file`,
  },
  C3: {
    document: "0054619475",
    url: `${source}/nota-metodologica-c3-cuidado-na-gestacao-e-puerperio/@@download/file`,
  },
} as const;

const practices = {
  C2: {
    A: "Consulta presencial de puericultura até o 30º dia",
    B: "Nove consultas de puericultura até dois anos",
    C: "Nove datas com peso e altura",
    D: "Duas visitas até seis meses, uma até o 30º dia (pontuação integral para eAP)",
    E: "Séries de doses completas nos registros do PEC local",
  },
  C3: {
    A: "Consulta de pré-natal até a 12ª semana",
    B: "Sete consultas de pré-natal",
    C: "Sete datas com pressão arterial registrada",
    D: "Sete datas com peso e altura",
    E: "Três visitas após a primeira consulta do pré-natal (pontuação integral para eAP)",
    F: "dTpa registrada a partir da 20ª semana",
    G: "Testes ou exames avaliados para sífilis, HIV e hepatites B e C no primeiro trimestre",
    H: "Testes ou exames avaliados para sífilis e HIV no terceiro trimestre",
    I: "Consulta puerperal até o 42º dia",
    J: "Visita puerperal até o 42º dia (pontuação integral para eAP)",
    K: "Atendimento odontológico qualificado na gestação",
  },
} as const;

// Pesos dos Quadros 01 das fichas SEI 0054824593 (C2) e 0054619475 (C3).
const weights = {
  C2: { A: 20, B: 20, C: 20, D: 20, E: 20 },
  C3: { A: 10, B: 9, C: 9, D: 9, E: 9, F: 9, G: 9, H: 9, I: 9, J: 9, K: 9 },
} as const;

export interface MaternalObservation {
  month: string | null;
  cutoff: string | null;
  assessedOn: string | null;
  teamQualified?: boolean;
  localWindowCovered: boolean;
  ongoing: number;
  completed: number;
  postpartum?: number;
  missingOutcome?: number;
  excludedRecords?: number;
  criteria: Record<string, [number, number]>;
}

interface MaternalPracticeEvidence {
  id: string;
  label: string;
  observedOngoing: number | null;
  observedCompleted: number | null;
}

interface MaternalResultEvidence {
  reason: string;
  criteria: MaternalPracticeEvidence[];
  evidence?: {
    observedThrough: string;
    observedOngoing: number;
    observedCompleted: number;
    completedLandmark: "AGE_TWO" | "POSTPARTUM_D42";
    observedPostpartum?: number;
    missingRecordedOutcome?: number;
    closedCohort?: { people: number; earnedPoints: number; scorePercent: number };
  };
}

export type MaternalCareResult = MaternalResultEvidence & (
  { status: "READY"; numerator: number; denominator: number; value: number; unit: "percent";
    limitation: string; excludedRecords: number } |
  { status: "NO_DATA" | "MISSING_REQUIRED_CRITERIA" }
);

const limitation = "Apuração dos pontos comprovados na coorte vinculada do PEC local. CadSUS, SCNES, RNDS e a produção externa ainda precisam ser reconciliados para o resultado do SIAPS.";
const validCount = (value: number | null): value is number => value !== null && Number.isSafeInteger(value) && value >= 0;

export function maternalCarePublication(code: MaternalCareCode, month: string, currentMonth: string,
  cutoff: string | null, observation?: MaternalObservation): MaternalCareResult {
  const criteria = Object.entries(practices[code]).map(([id, label]) => ({
    id, label, observedOngoing: observation?.criteria?.[id]?.[0] ?? null,
    observedCompleted: observation?.criteria?.[id]?.[1] ?? null,
  }));
  if (!cutoff || month > cutoff.slice(0, 7)) {
    return { status: "NO_DATA", reason: "O registro mais recente do PEC local precede a competência.", criteria };
  }

  const evidence: MaternalCareResult["evidence"] = observation?.assessedOn ? {
    observedThrough: observation.assessedOn,
    observedOngoing: observation.ongoing,
    observedCompleted: observation.completed,
    completedLandmark: code === "C2" ? "AGE_TWO" : "POSTPARTUM_D42",
    observedPostpartum: observation.postpartum,
    missingRecordedOutcome: observation.missingOutcome,
  } : undefined;

  const end = competenceEnd(month);
  if (month >= currentMonth || cutoff < end || (observation?.assessedOn && observation.assessedOn < end)) {
    return {
      status: "MISSING_REQUIRED_CRITERIA",
      reason: "A competência está aberta ou a cópia termina antes do encerramento. As contagens são evidência parcial.",
      criteria,
      evidence,
    };
  }
  if (observation?.teamQualified === false) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local.", criteria, evidence };
  }
  if (!observation?.localWindowCovered || !evidence) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "Alguma fonte local não cobre a janela da coorte nesta competência.", criteria, evidence };
  }
  const { ongoing, completed, excludedRecords = 0 } = observation;
  const denominator = ongoing + completed;
  if (!validCount(ongoing) || !validCount(completed) || !validCount(excludedRecords) || !validCount(denominator)) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "A coorte local não passou nas verificações de integridade.", criteria, evidence };
  }
  if (denominator === 0) {
    return {
      status: excludedRecords > 0 ? "MISSING_REQUIRED_CRITERIA" : "NO_DATA",
      reason: excludedRecords > 0 ? "A coorte contém episódios com datas de desfecho conflitantes." : "A coorte local elegível está vazia nesta competência.",
      criteria,
      evidence,
    };
  }
  const ruleWeights: Readonly<Record<string, number>> = weights[code];
  let ongoingPoints = 0;
  let completedPoints = 0;
  for (const criterion of criteria) {
    const { id, observedOngoing, observedCompleted } = criterion;
    if (!validCount(observedOngoing) || observedOngoing > ongoing ||
        !validCount(observedCompleted) || observedCompleted > completed) {
      return { status: "MISSING_REQUIRED_CRITERIA", reason: "Uma prática não tem contagens válidas para os dois recortes da coorte.", criteria, evidence };
    }
    ongoingPoints += ruleWeights[id] * observedOngoing;
    completedPoints += ruleWeights[id] * observedCompleted;
  }
  // NT 08/2026: meses sem o marco final não entram na avaliação quadrimestral.
  if (completed > 0) {
    evidence.closedCohort = { people: completed, earnedPoints: completedPoints, scorePercent: completedPoints / completed };
  }
  const numerator = ongoingPoints + completedPoints;
  return { status: "READY", reason: limitation, limitation, numerator, denominator, value: numerator / denominator,
    unit: "percent", excludedRecords, criteria, evidence };
}

export async function loadPecMaternalCare(scope: PecTeamScope, firstMonth: string, lastMonth: string, currentMonth: string) {
  const months: string[] = [];
  for (let month = firstMonth; month <= lastMonth; month = shiftApsCompetence(month, 1)) months.push(month);
  // A série de quatro meses numa consulta única leva C3 a ~84 s na fonte local (limite de 24 s);
  // cada mês isolado fica em ~2 s (C2) e ~16 s (C3). Monta a série mês a mês, com duas consultas
  // simultâneas por código, para não estourar o statement_timeout.
  async function loadMonthByMonth(sql: string) {
    const rows = new Map<string, MaternalObservation>();
    let next = 0;
    const workers = Array.from({ length: Math.min(2, months.length) }, async () => {
      while (next < months.length) {
        const month = months[next++];
        const found = await queryPEC<MaternalObservation>(sql, [scope.cnes, scope.ine, `${month}-01`, `${month}-01`]);
        const row = found.find(item => item.month === month) ?? found[0];
        if (row) rows.set(month, row);
      }
    });
    await Promise.all(workers);
    return rows;
  }
  const [child, pregnancy] = await Promise.all([
    loadMonthByMonth(childCareQuery), loadMonthByMonth(pregnancyCareQuery),
  ]);
  const sourceThrough = child.get(months[0])?.cutoff ?? pregnancy.get(months[0])?.cutoff ?? null;
  const byMonth = new Map<string, Record<MaternalCareCode, MaternalCareResult>>();
  for (const month of months) {
    byMonth.set(month, {
      C2: maternalCarePublication("C2", month, currentMonth, child.get(month)?.cutoff ?? null, child.get(month)),
      C3: maternalCarePublication("C3", month, currentMonth, pregnancy.get(month)?.cutoff ?? null, pregnancy.get(month)),
    });
  }
  return { sourceThrough, byMonth };
}

type MaternalNominalRow = {
  cutoff: string | null;
  covered_since: string | null;
  covered_through: string | null;
  assessed_on: string | null;
  team_type: string | null;
  is_eap: boolean | null;
  team_qualified: boolean | null;
  unfiltered_total: number | null;
  earliest_begins: string | null;
  excluded_records: number | null;
  total: number | null;
  person: string | null;
  name: string | null;
  birth_date: string | null;
  mother_name: string | null;
  micro_area: string | null;
  cohort_stage: "ongoing" | "completed" | "postpartum" | null;
  trimester_stage?: "completed" | "postpartum" | "trimester_1" | "trimester_2" | "trimester_3" | "ongoing_no_dum" | null;
  points: number | null;
  a: boolean | null;
  b: boolean | null;
  c: boolean | null;
  d: boolean | null;
  e: boolean | null;
  f?: boolean | null;
  g?: boolean | null;
  h?: boolean | null;
  i?: boolean | null;
  j?: boolean | null;
  k?: boolean | null;
};

export async function loadMaternalContributions(input: PecTeamScope & {
  code: MaternalCareCode;
  month: string;
  page: number;
  pageSize: number;
  currentMonth?: string;
  contribution?: "counted" | "pending";
  search?: string;
  area?: string;
  practice?: string;
  cohortStage?: string;
}) {
  const sql = input.code === "C2" ? childCareNominalQuery : pregnancyCareNominalQuery;
  const rows = await queryPEC<MaternalNominalRow>(sql, [
    input.cnes,
    input.ine,
    `${input.month}-01`,
    `${input.month}-01`,
    input.pageSize + 1,
    (input.page - 1) * input.pageSize,
    input.search || null,
    input.area || null,
    input.contribution || null,
    input.practice || null,
    input.cohortStage || null,
  ]);
  const meta = rows[0];
  const cutoff = meta?.cutoff ?? null;
  const end = competenceEnd(input.month);
  if (!cutoff || input.month > cutoff.slice(0, 7)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O registro mais recente do PEC local precede a competência." });
  }
  if ((input.currentMonth && input.month >= input.currentMonth) || cutoff < end || (meta?.assessed_on && meta.assessed_on < end)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A competência está aberta ou a cópia termina antes do encerramento." });
  }
  if (!meta?.team_qualified) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O vínculo do tipo de equipe ainda não foi comprovado no PEC local." });
  }
  const coveredSince = meta.covered_since ?? null;
  const coveredThrough = meta.covered_through ?? null;
  const earliestBegins = meta.earliest_begins ?? `${input.month}-01`;
  if (!coveredSince || !coveredThrough || coveredThrough < end || coveredSince > earliestBegins) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alguma fonte local não cobre a janela da coorte nesta competência." });
  }
  if ((meta.unfiltered_total ?? 0) === 0 && (meta.excluded_records ?? 0) > 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A coorte contém episódios com datas de desfecho conflitantes ou identificação incompleta." });
  }
  const teamType = (meta.team_type === "76" ? "76" : "70") as "70" | "76";
  const isEap = Boolean(meta.is_eap);
  const keys = input.code === "C2" ? ["A", "B", "C", "D", "E"] : "ABCDEFGHIJK".split("");
  const people = rows.flatMap(row => {
    if (row.name === null) return [];
    const statuses: Record<string, PracticeStatus> = {};
    for (const key of keys) {
      const flag = row[key.toLowerCase() as keyof MaternalNominalRow];
      statuses[key] = flag ? "met" : "pending";
    }
    return [{
      ...(row.person ? { person: String(row.person) } : {}),
      name: row.name,
      birthDate: row.birth_date,
      motherName: row.mother_name,
      microArea: row.micro_area,
      numerator: row.points ?? 0,
      denominator: 100,
      cohortStage: row.cohort_stage ?? undefined,
      trimesterStage: row.trimester_stage ?? undefined,
      practices: buildNominalPracticeItems(input.code, statuses, { isEap }),
    }];
  });
  return {
    rows: people.slice(0, input.pageSize),
    total: meta?.total ?? 0,
    page: input.page,
    hasNextPage: input.page < 500 && people.length > input.pageSize,
    sourceThrough: cutoff,
    teamType,
    eapAutoCredit: isEap,
  };
}
