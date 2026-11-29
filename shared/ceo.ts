// Produção mínima mensal dos Centros de Especialidades Odontológicas.
// Portaria GM/MS nº 1.464/2011, que alterou o anexo da Portaria GM/MS nº 600/2006.
export const ceoPagePath = "/saude-bucal/ceo";
export const ceoSource = {
  document: "Portaria GM/MS nº 1.464, de 24 de junho de 2011",
  url: "https://bvsms.saude.gov.br/bvs/saudelegis/gm/2011/prt1464_24_06_2011.html",
} as const;

export const ceoTypes = ["I", "II", "III"] as const;
export type CeoType = typeof ceoTypes[number];
export const ceoGroups = ["basicos", "periodontia", "endodontia", "cirurgia"] as const;
export type CeoGroup = typeof ceoGroups[number];

export const ceoGroupLabels: Record<CeoGroup, string> = {
  basicos: "Procedimentos básicos",
  periodontia: "Periodontia",
  endodontia: "Endodontia",
  cirurgia: "Cirurgia oral",
};

export const ceoGoals: Record<CeoType, Record<CeoGroup, number>> = {
  I: { basicos: 80, periodontia: 60, endodontia: 35, cirurgia: 80 },
  II: { basicos: 110, periodontia: 90, endodontia: 60, cirurgia: 90 },
  III: { basicos: 190, periodontia: 150, endodontia: 95, cirurgia: 170 },
};

export const ceoProcedures: Record<CeoGroup, readonly string[]> = {
  basicos: [
    "0101020058", "0101020066", "0101020074", "0101020082", "0101020090", "0307010015", "0307010023",
    "0307010031", "0307010040", "0307020070", "0307030016", "0307030024", "0414020120", "0414020138",
  ],
  periodontia: ["0307030032", "0414020081", "0414020154", "0414020162", "0414020375"],
  endodontia: [
    "0307020037", "0307020045", "0307020053", "0307020061", "0307020088", "0307020096", "0307020100", "0307020118",
  ],
  cirurgia: [
    "0201010232", "0201010348", "0201010526", "0307010058", "0404020445", "0404020488", "0404020577", "0404020615",
    "0404020623", "0404020674", "0414010345", "0414010361", "0414010388", "0401010082", "0404010512", "0404020038",
    "0404020054", "0404020089", "0404020097", "0404020100", "0404020313", "0404020631", "0414010256", "0414020022",
    "0414020030", "0414020049", "0414020057", "0414020065", "0414020073", "0414020090", "0414020146", "0414020170",
    "0414020200", "0414020219", "0414020243", "0414020278", "0414020294", "0414020359", "0414020367", "0414020383",
    "0414020405",
  ],
};
/** §1: ao menos 50% dos básicos devem ser restauradores. */
export const ceoRestorative = ["0307010023", "0307010031", "0307010040"] as const;
/** §2: ao menos 20% da endodontia em dentes permanentes com três ou mais raízes. */
export const ceoMultiRoot = ["0307020053", "0307020096"] as const;

const groupByCode = new Map<string, CeoGroup>(
  ceoGroups.flatMap(group => ceoProcedures[group].map(code => [code, group] as const)));
export function ceoGroupOf(code: string): CeoGroup | null {
  return groupByCode.get(code) ?? null;
}
/** Família dos códigos odontológicos do SIGTAP usada para destacar produção fora das listas. */
export function isDentalProcedure(code: string) {
  return /^(0101020|0307|0414)/.test(code);
}

export type CeoRow = {
  code: string; name: string | null; cbo: string | null; cboName: string | null;
  professional: string | null; specialNeeds: boolean | null; quantity: number;
};

export type CeoGoalResult = {
  group: CeoGroup; goal: number; produced: number; reached: boolean;
  /** Apenas básicos: quantidade em atendimentos marcados como paciente com necessidades especiais. */
  specialNeeds?: number;
  /** Básicos: parcela restauradora; endodontia: parcela em dentes com três ou mais raízes. */
  share?: { produced: number; required: number; reached: boolean };
};

export function summarizeCeoGoals(rows: CeoRow[], type: CeoType) {
  const produced = Object.fromEntries(ceoGroups.map(group => [group, 0])) as Record<CeoGroup, number>;
  let specialNeeds = 0;
  let restorative = 0;
  let multiRoot = 0;
  let outsideList = 0;
  for (const row of rows) {
    const group = ceoGroupOf(row.code);
    if (!group) {
      if (isDentalProcedure(row.code)) outsideList += row.quantity;
      continue;
    }
    if (group === "basicos") {
      if (row.specialNeeds !== true) continue;
      specialNeeds += row.quantity;
      if ((ceoRestorative as readonly string[]).includes(row.code)) restorative += row.quantity;
    }
    if (group === "endodontia" && (ceoMultiRoot as readonly string[]).includes(row.code)) multiRoot += row.quantity;
    produced[group] += row.quantity;
  }
  const basicWithoutFlag = rows.filter(row => ceoGroupOf(row.code) === "basicos" && row.specialNeeds !== true)
    .reduce((sum, row) => sum + row.quantity, 0);
  const goals: CeoGoalResult[] = ceoGroups.map(group => {
    const goal = ceoGoals[type][group];
    const result: CeoGoalResult = { group, goal, produced: produced[group], reached: produced[group] >= goal };
    if (group === "basicos") {
      const required = Math.ceil(goal / 2);
      result.specialNeeds = specialNeeds;
      result.share = { produced: restorative, required, reached: restorative >= required };
      result.reached = result.reached && result.share.reached;
    }
    if (group === "endodontia") {
      const required = Math.ceil(goal * 0.2);
      result.share = { produced: multiRoot, required, reached: multiRoot >= required };
      result.reached = result.reached && result.share.reached;
    }
    return result;
  });
  return { goals, basicWithoutFlag, outsideList };
}
