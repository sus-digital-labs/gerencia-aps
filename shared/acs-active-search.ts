import type { CareLineCode } from "./territorial-classification";

export type ActiveSearchActionKind = "visit" | "registry_review" | "clinical_referral" | "guidance";
export type ActiveSearchOriginKind = "care" | "cvat" | "registry";

export const ACTIVE_SEARCH_ACTION_LABELS: Record<ActiveSearchActionKind, string> = {
  visit: "Visita domiciliar",
  registry_review: "Revisão cadastral",
  clinical_referral: "Encaminhamento clínico / UBS",
  guidance: "Orientação / busca de exame ou vacina",
};

export type ActiveSearchReason = {
  origin: ActiveSearchOriginKind;
  code: CareLineCode | "CVAT" | "CAD";
  label: string;
  actionKind: ActiveSearchActionKind;
  detail: string;
};

/** Práticas cuja pendência envolve visita domiciliar em eSF (tipo 70). Nunca inclui C7 nem eAP (tipo 76). */
const VISIT_PRACTICES_BY_LINE: Partial<Record<CareLineCode, ReadonlySet<string>>> = {
  C2: new Set(["D"]),
  C3: new Set(["D"]),
  C4: new Set(["D"]),
  C5: new Set(["D"]),
  C6: new Set(["D"]),
};

/**
 * Classifica o tipo de ação de busca ativa para uma pendência de linha clínica,
 * garantindo que C7 e equipes eAP (tipo 76) nunca recomendem visita domiciliar.
 */
export function classifyCareReasonAction(input: {
  code: CareLineCode;
  pendingPracticeIds: readonly string[];
  teamType: "70" | "76";
}): ActiveSearchActionKind {
  if (input.teamType === "76") {
    return input.code === "C7" ? "guidance" : "clinical_referral";
  }
  if (input.code === "C7") {
    return "guidance";
  }
  const visitPractices = VISIT_PRACTICES_BY_LINE[input.code];
  if (visitPractices && input.pendingPracticeIds.some(id => visitPractices.has(id))) {
    return "visit";
  }
  return "clinical_referral";
}

/** Prioriza a ação principal de um cidadão consolidado a partir de múltiplos motivos. */
export function selectPrimaryAction(
  reasons: readonly ActiveSearchReason[],
  teamType: "70" | "76",
): ActiveSearchActionKind {
  const allowedOrder: ActiveSearchActionKind[] = teamType === "76"
    ? ["registry_review", "clinical_referral", "guidance"]
    : ["visit", "registry_review", "clinical_referral", "guidance"];
  for (const candidate of allowedOrder) {
    if (reasons.some(reason => reason.actionKind === candidate)) {
      return candidate;
    }
  }
  return teamType === "76" ? "guidance" : "guidance";
}
