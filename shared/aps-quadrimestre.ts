import { shiftApsCompetence } from "./aps-competence";

export type ApsQuarterNumber = 1 | 2 | 3;

export type ApsQuadrimestreInfo = {
  id: string;
  year: number;
  quarter: ApsQuarterNumber;
  label: string;
  shortLabel: string;
  months: [string, string, string, string];
  closingMonth: string;
};

/** Indicadores cuja apuração no último mês do quadrimestre já representa a janela de coorte/condição acumulada. */
const CLOSING_MONTH_INDICATORS = new Set([
  "C2", "C3", "C4", "C5", "C6", "C7",
  "CVAT1", "CVAT2", "CVAT3", "CVAT4", "CVAT5", "CVAT6",
]);

/** Indicadores de eventos/procedimentos por competência cujo consolidado quadrimestral agrega numerador/denominador dos 4 meses fechados. */
const ADDITIVE_RATE_INDICATORS = new Set(["C1", "B1", "B2", "B3", "B5", "B6", "M1", "M2"]);

export function quadrimestreForMonth(month: string): ApsQuadrimestreInfo | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const quarter: ApsQuarterNumber = mon <= 4 ? 1 : mon <= 8 ? 2 : 3;
  const startMonth = (quarter - 1) * 4 + 1;
  const m1 = `${year}-${String(startMonth).padStart(2, "0")}`;
  const months: [string, string, string, string] = [
    m1,
    shiftApsCompetence(m1, 1),
    shiftApsCompetence(m1, 2),
    shiftApsCompetence(m1, 3),
  ];
  const periodLabel = quarter === 1 ? "Jan–Abr" : quarter === 2 ? "Mai–Ago" : "Set–Dez";
  return {
    id: `${year}-Q${quarter}`,
    year,
    quarter,
    label: `${quarter}º Quadrimestre de ${year} (${periodLabel})`,
    shortLabel: `${year} · Q${quarter}`,
    months,
    closingMonth: months[3],
  };
}

export type QuadrimestreMonthEntry = {
  referenceMonth: string;
  status: string;
  unit?: "percent" | "factor" | "score" | "per_person";
  numerator?: number;
  denominator?: number;
  value?: number;
  concept?: string | null;
  reason?: string;
};

export type QuadrimestreAggregationResult = {
  quarter: ApsQuadrimestreInfo;
  method: "closing_competence" | "pooled_numerator_denominator";
  methodNote: string;
} & (
  | {
    status: "READY";
    value: number;
    unit: "percent" | "factor" | "score" | "per_person";
    numerator: number;
    denominator: number;
    concept?: string | null;
  }
  | {
    status: "INCOMPLETE_QUARTER" | "UNAVAILABLE";
    reason: string;
  }
);

/**
 * Consolida um indicador por quadrimestre fechado (Q1/Q2/Q3) segundo a NT 08/2026,
 * sem nunca calcular média aritmética ou soma cega de percentuais mensais.
 */
export function summarizeQuadrimestreForIndicator(
  code: string,
  history: readonly QuadrimestreMonthEntry[],
  selectedMonth: string,
  currentMonth: string,
): QuadrimestreAggregationResult | null {
  const quarter = quadrimestreForMonth(selectedMonth);
  if (!quarter) return null;

  const isClosingIndicator = CLOSING_MONTH_INDICATORS.has(code) || !ADDITIVE_RATE_INDICATORS.has(code);
  const method = isClosingIndicator ? "closing_competence" : "pooled_numerator_denominator";

  if (quarter.closingMonth >= currentMonth) {
    return {
      quarter,
      method,
      methodNote: isClosingIndicator
        ? "Leitura pelo mês de encerramento do quadrimestre (sem média de percentuais)."
        : "Agregação ponderada por numerador e denominador dos 4 meses fechados (nunca média simples).",
      status: "INCOMPLETE_QUARTER",
      reason: `Quadrimestre em andamento: o fechamento oficial ocorre em ${quarter.closingMonth}. Competências abertas não entram na consolidação quadrimestral.`,
    };
  }

  if (isClosingIndicator) {
    const closing = history.find(item => item.referenceMonth === quarter.closingMonth);
    if (!closing || closing.status !== "READY" || typeof closing.value !== "number" || typeof closing.numerator !== "number" || typeof closing.denominator !== "number") {
      return {
        quarter,
        method,
        methodNote: "Leitura pelo mês de encerramento do quadrimestre (sem média de percentuais).",
        status: "UNAVAILABLE",
        reason: closing?.reason ?? `A competência de encerramento (${quarter.closingMonth}) ainda não possui cálculo consolidado pronto.`,
      };
    }
    return {
      quarter,
      method,
      methodNote: `Apuração no fechamento de ${quarter.closingMonth} conforme metodologia acumulada do indicador (sem média simples mensal).`,
      status: "READY",
      value: closing.value,
      unit: closing.unit ?? "percent",
      numerator: closing.numerator,
      denominator: closing.denominator,
      concept: closing.concept ?? null,
    };
  }

  const entries = quarter.months.map(month => history.find(item => item.referenceMonth === month));
  const missingMonths = quarter.months.filter((_month, index) => {
    const entry = entries[index];
    return !entry || entry.status !== "READY" || entry.unit !== "percent" || typeof entry.numerator !== "number" || typeof entry.denominator !== "number";
  });

  if (missingMonths.length > 0) {
    return {
      quarter,
      method,
      methodNote: "Agregação ponderada por numerador e denominador dos 4 meses fechados (nunca média simples).",
      status: "UNAVAILABLE",
      reason: `Série quadrimestral incompleta (${missingMonths.join(", ")}). Não é feita média simples sobre meses parciais.`,
    };
  }

  let totalNumerator = 0;
  let totalDenominator = 0;
  for (const entry of entries) {
    totalNumerator += entry!.numerator!;
    totalDenominator += entry!.denominator!;
  }
  if (totalDenominator <= 0) {
    return {
      quarter,
      method,
      methodNote: "Agregação ponderada por numerador e denominador dos 4 meses fechados (nunca média simples).",
      status: "UNAVAILABLE",
      reason: "Sem denominador acumulado no quadrimestre.",
    };
  }

  return {
    quarter,
    method,
    methodNote: "Soma exata dos numeradores sobre soma exata dos denominadores nos 4 meses do quadrimestre (nunca média simples dos percentuais).",
    status: "READY",
    value: (100 * totalNumerator) / totalDenominator,
    unit: "percent",
    numerator: totalNumerator,
    denominator: totalDenominator,
    concept: null,
  };
}
