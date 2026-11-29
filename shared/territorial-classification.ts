import { INDICATOR_NAMES } from "./aps-indicators";

export const CARE_LINE_CODES = ["C2", "C3", "C4", "C5", "C6", "C7"] as const;
export type CareLineCode = (typeof CARE_LINE_CODES)[number];

export const CARE_LINE_SHORT_LABELS: Record<CareLineCode, string> = {
  C2: "C2 · Infantil",
  C3: "C3 · Gestação/Puerpério",
  C4: "C4 · Diabetes",
  C5: "C5 · Hipertensão",
  C6: "C6 · Pessoa Idosa",
  C7: "C7 · Saúde da Mulher",
};

/**
 * Eixo A em /vinculos: vínculo territorial, completude cadastral (CI/CDT <= 24m) e acompanhamento (>= 2 contatos).
 * Independente do Eixo B (linhas de cuidado clínicas C2-C7).
 */
export type TerritorialAxisState =
  | "ter_updated_tracked"
  | "ter_updated_untracked"
  | "ter_outdated_incomplete";

export const TERRITORIAL_AXIS_LABELS: Record<TerritorialAxisState, string> = {
  ter_updated_tracked: "Cadastro em dia e acompanhado",
  ter_updated_untracked: "Cadastro em dia, acompanhamento pendente",
  ter_outdated_incomplete: "Cadastro ausente ou defasado (>24m)",
};

/**
 * Eixo B em /vinculos: 6 estados explícitos para cada linha de cuidado (ou fonte global da pessoa).
 */
export type CareLineState =
  | "eligible_met"
  | "eligible_partial"
  | "eligible_pending"
  | "not_eligible"
  | "insufficient_evidence"
  | "source_unavailable";

export const CARE_LINE_STATE_LABELS: Record<CareLineState, string> = {
  eligible_met: "Elegível · critério atendido",
  eligible_partial: "Elegível · parcial",
  eligible_pending: "Elegível · pendente",
  not_eligible: "Não elegível",
  insufficient_evidence: "Evidência insuficiente",
  source_unavailable: "Fonte indisponível",
};

export type CareLineTag = {
  code: CareLineCode;
  label: string;
  state: CareLineState;
  numerator: number;
  denominator: number;
  cohortStage?: "ongoing" | "completed" | "postpartum";
};

export type ClinicalEvidenceStatus =
  | "verified_lines"
  | "no_observed_line_with_ci"
  | "insufficient_evidence_missing_ci"
  | "source_unavailable";

export type TerritorialAxisFilter = "all" | "tracked" | "untracked" | "outdated";
export type CareLineFilter = "all" | "with_care" | "pending_care" | "only_territorial" | "insufficient" | CareLineCode;

export type CareClassificationLineStatus = {
  code: CareLineCode;
  available: boolean;
  eligibleCount: number;
  reason?: string;
};

export type CvatAxisSummary = {
  totalInScope: number;
  axisA: {
    updatedTracked: number;
    updatedUntracked: number;
    outdatedIncomplete: number;
  };
  axisB: {
    authorized: boolean;
    withCareLine: number;
    withPendingCareLine: number;
    withoutObservedCareLineWithCi: number;
    insufficientCiEvidence: number;
    undeterminedDueToSource: number;
    byLine: Record<CareLineCode, number>;
    unavailableLines: CareClassificationLineStatus[];
  };
};

export function classifyTerritorialAxis(input: {
  individualCurrent: boolean;
  householdCurrent: boolean;
  tracked: boolean | null;
}): TerritorialAxisState {
  if (!input.individualCurrent || !input.householdCurrent) return "ter_outdated_incomplete";
  return input.tracked ? "ter_updated_tracked" : "ter_updated_untracked";
}

export function classifyCareLineState(input: {
  numerator: number;
  denominator: number;
  cohortStage?: "ongoing" | "completed" | "postpartum";
}): CareLineState {
  if (input.denominator <= 0) return "insufficient_evidence";
  if (input.numerator >= input.denominator) return "eligible_met";
  if (input.numerator > 0) return "eligible_partial";
  return "eligible_pending";
}

export function careLineFullName(code: CareLineCode): string {
  return INDICATOR_NAMES[code];
}
