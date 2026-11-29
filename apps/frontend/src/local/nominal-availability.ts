import { NOMINAL_METRIC_CODES } from "@shared/aps-indicators";
import type { PecResult } from "./pec";

/** A lista nominal só abre com resultado pronto de um indicador nominal e competência encerrada. */
export function canOpenNominalForResult(
  code: string,
  result: Pick<PecResult, "status"> | undefined,
  month: string,
  currentMonth: string,
): boolean {
  return Boolean(
    result?.status === "READY"
    && month < currentMonth
    && (NOMINAL_METRIC_CODES as readonly string[]).includes(code),
  );
}

export function nominalUnavailableTitle(status: PecResult["status"] | undefined) {
  if (status === "MISSING_REQUIRED_CRITERIA") return "Evidência ou janela da fonte insuficiente";
  if (status === "BLOCKED_BY_DATA_CONTRACT") return "Fonte bloqueada pelo contrato de dados";
  if (status === "API_UNAVAILABLE") return "Consulta ao PEC indisponível";
  if (status === "NO_DATA") return "Sem registros elegíveis no recorte";
  return "Lista nominal indisponível neste recorte";
}
