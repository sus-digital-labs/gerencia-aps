import { APS_INDICATOR_GROUPS } from "./aps-indicators";

export const indicatorDivergencePagePath = "/indicadores-aps/divergencia-dados-indicadores";
export const oralHealthIndicatorCodes = APS_INDICATOR_GROUPS.dental.codes;
export const divergenceIndicators = {
  B6: "Tratamento Restaurador Atraumático",
  B3: "Exodontias",
  B5: "Procedimentos Odontológicos Preventivos",
  B4: "Escovação supervisionada",
  B1: "Primeira consulta",
  B2: "Tratamentos concluídos",
} satisfies Record<(typeof oralHealthIndicatorCodes)[number], string>;
