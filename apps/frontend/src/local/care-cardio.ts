import { canOpenNominalForResult, nominalUnavailableTitle } from "./nominal-availability";
import type { PecResult } from "./pec";

export type CardioState = "PENDING" | "READY" | "EMPTY" | "INSUFFICIENT" | "BLOCKED" | "ERROR";

/** Estados que a seção precisa distinguir sem confundir indisponibilidade com população vazia. */
export function cardioState(result: Pick<PecResult, "status"> | undefined): CardioState {
  if (!result) return "PENDING";
  if (result.status === "READY") return "READY";
  if (result.status === "NO_DATA") return "EMPTY";
  if (result.status === "MISSING_REQUIRED_CRITERIA") return "INSUFFICIENT";
  if (result.status === "BLOCKED_BY_DATA_CONTRACT") return "BLOCKED";
  return "ERROR";
}

/** Chave de remontagem da lista: troca de equipe, competência ou indicador nunca reaproveita linhas antigas. */
export function cardioNominalKey(scope: { team?: { cnes: string; ine: string } | null; month: string }, code: string) {
  return `${scope.team?.cnes ?? ""}/${scope.team?.ine ?? ""}/${scope.month}/${code}`;
}

export type CardioNominalReason = "PROFILE" | "UNIT" | "NOT_PRIMARY" | "NOT_READY" | "OPEN_COMPETENCE" | null;

/**
 * Disponibilidade da lista de UM indicador. O estado do outro indicador nunca entra na conta:
 * C4 indisponível não impede selecionar e consultar C5 na própria seção.
 */
export function cardioNominalAvailability(input: {
  code: string;
  result?: Pick<PecResult, "status">;
  canNominal: boolean;
  nominalAllowed: boolean;
  primary: boolean;
  month: string;
  currentMonth: string;
}): { open: boolean; reason: CardioNominalReason } {
  if (!input.canNominal) return { open: false, reason: "PROFILE" };
  if (!input.nominalAllowed) return { open: false, reason: "UNIT" };
  if (!input.primary) return { open: false, reason: "NOT_PRIMARY" };
  if (!canOpenNominalForResult(input.code, input.result, input.month, input.currentMonth)) {
    return {
      open: false,
      reason: input.result?.status === "READY" && input.month >= input.currentMonth ? "OPEN_COMPETENCE" : "NOT_READY",
    };
  }
  return { open: true, reason: null };
}

export function cardioNominalReasonText(reason: CardioNominalReason, result?: Pick<PecResult, "status">) {
  if (reason === "PROFILE") return "A lista nominal não está liberada para o seu perfil.";
  if (reason === "UNIT") return "A lista nominal desta unidade não está liberada no seu vínculo do PEC.";
  if (reason === "NOT_PRIMARY") return "Selecione uma equipe eSF ou eAP para consultar a lista.";
  if (reason === "OPEN_COMPETENCE") return "A lista nominal exige competência encerrada.";
  return nominalUnavailableTitle(result?.status);
}
