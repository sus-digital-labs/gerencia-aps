export type PortariaBand = "ótimo" | "bom" | "suficiente" | "regular";

export type FinancialIndicatorClassification = {
  code: string;
  name: string;
  status: string;
  value: number | null;
  concept: PortariaBand | null;
};

export type FinancialComponentStatus = {
  id: "fixo" | "vinculo_acompanhamento" | "qualidade" | "estrategicas";
  title: string;
  normativeReference: string;
  localReadiness: "partial_metrics_only" | "blocked_missing_external";
  missingParameters: string[];
  amountBrl: null;
};

export type FinancialSummaryReport = {
  normativeBase: string;
  estimationStatus: "BLOCKED_MISSING_PARAMETERS";
  estimationReason: string;
  missingParameters: string[];
  bandCounts: Record<PortariaBand, number> & { unavailable: number };
  indicators: FinancialIndicatorClassification[];
  components: FinancialComponentStatus[];
};

const BAND_THRESHOLD_NOTE = "Portaria GM/MS 3.493/2024 e Notas Técnicas da cofinanciamento APS";

export function normalizePortariaBand(concept?: string | null): PortariaBand | null {
  if (!concept) return null;
  const lower = concept.toLowerCase();
  if (lower === "ótimo" || lower === "otimo") return "ótimo";
  if (lower === "bom") return "bom";
  if (lower === "suficiente") return "suficiente";
  if (lower === "regular") return "regular";
  return null;
}

/**
 * Monta o resumo financeiro pela Portaria GM/MS 3.493/2024 exclusivamente a partir
 * das faixas apuradas no PEC local. Nunca estima nem inventa valores em R$ quando
 * faltam parâmetros oficiais externos (porte IBGE, IED, equipes pagas SCNES/e-Gestor).
 */
export function buildFinancialSummary(input: {
  indicators: ReadonlyArray<{
    code: string;
    name: string;
    status: string;
    value?: number | null;
    concept?: string | null;
  }>;
  hasSiapsComplements: boolean;
}): FinancialSummaryReport {
  const bandCounts: Record<PortariaBand, number> & { unavailable: number } = {
    ótimo: 0,
    bom: 0,
    suficiente: 0,
    regular: 0,
    unavailable: 0,
  };

  const classified: FinancialIndicatorClassification[] = input.indicators.map(item => {
    const band = item.status === "READY" ? normalizePortariaBand(item.concept) : null;
    if (band) bandCounts[band] += 1;
    else bandCounts.unavailable += 1;
    return {
      code: item.code,
      name: item.name,
      status: item.status,
      value: typeof item.value === "number" ? item.value : null,
      concept: band,
    };
  });

  const missingParameters = [
    "Estrato do Índice de Equidade e Dimensionamento (IED) oficial do município no Ministério da Saúde",
    "Quantidade de equipes homologadas e custeadas na competência (SCNES / e-Gestor APS)",
    "Valores de repasse federal por competência financeira / portarias específicas vigentes",
    ...(!input.hasSiapsComplements ? ["Complementos do SIAPS (população de referência e bônus de satisfação)"] : []),
  ];

  const components: FinancialComponentStatus[] = [
    {
      id: "fixo",
      title: "Componente Fixo (manutenção de equipes)",
      normativeReference: BAND_THRESHOLD_NOTE,
      localReadiness: "blocked_missing_external",
      missingParameters: [
        "Estrato IED municipal",
        "Homologação e competência de custeio SCNES/e-Gestor",
      ],
      amountBrl: null,
    },
    {
      id: "vinculo_acompanhamento",
      title: "Vínculo e Acompanhamento Territorial (CVAT)",
      normativeReference: "NT 30/2025 e Portaria GM/MS 3.493/2024",
      localReadiness: input.hasSiapsComplements ? "partial_metrics_only" : "blocked_missing_external",
      missingParameters: [
        "População de referência e fator financeiro oficial do SIAPS",
        ...(!input.hasSiapsComplements ? ["Arquivos complementares PBF/BPC e avaliações Meu SUS Digital"] : []),
      ],
      amountBrl: null,
    },
    {
      id: "qualidade",
      title: "Componente de Qualidade (eSF/eAP, eSB e eMulti)",
      normativeReference: BAND_THRESHOLD_NOTE,
      localReadiness: "partial_metrics_only",
      missingParameters: [
        "Tabela de valores financeiros por faixa e modalidade vigente no repasse federal",
        "Homologação final do quadrimestre no SIAPS",
      ],
      amountBrl: null,
    },
    {
      id: "estrategicas",
      title: "Ações Estratégicas e Programas de Indução",
      normativeReference: "Portaria GM/MS 3.493/2024",
      localReadiness: "blocked_missing_external",
      missingParameters: [
        "Adesões e tetos homologados por portaria específica (CEO, LRPD, SESB, Academia da Saúde)",
      ],
      amountBrl: null,
    },
  ];

  return {
    normativeBase: BAND_THRESHOLD_NOTE,
    estimationStatus: "BLOCKED_MISSING_PARAMETERS",
    estimationReason: "Cálculo monetário em R$ bloqueado porque o PEC local não contém estrato IED, equipes homologadas no e-Gestor nem portarias de teto financeiro. As faixas de desempenho abaixo refletem somente o cálculo técnico local.",
    missingParameters,
    bandCounts,
    indicators: classified,
    components,
  };
}
