import type { CarePracticeNominalCode } from "./aps-indicators";

export type PracticeStatus = "met" | "pending" | "incomplete" | "not_applicable";
export type PracticeCategory =
  | "consultation"
  | "vaccine"
  | "visit"
  | "measurement"
  | "pressure"
  | "exam"
  | "feet"
  | "dental";

export interface IndicatorPracticeDef {
  id: string;
  shortLabel: string;
  label: string;
  weight: number;
  category: PracticeCategory;
  eapAutoCredit?: boolean;
}

export interface NominalPracticeItem {
  id: string;
  shortLabel: string;
  label: string;
  weight: number;
  category: PracticeCategory;
  status: PracticeStatus;
  eapAutoCredit?: boolean;
}

/**
 * Catálogo canônico das boas práticas dos indicadores C2 a C7 (Notas Metodológicas SAPS/SEI),
 * compartilhado entre backend, lista nominal e exportação CSV.
 */
export const INDICATOR_PRACTICES: Record<CarePracticeNominalCode, readonly IndicatorPracticeDef[]> = {
  C2: [
    { id: "A", shortLabel: "1ª consulta ≤30d", label: "Consulta presencial de puericultura até o 30º dia", weight: 20, category: "consultation" },
    { id: "B", shortLabel: "9 consultas até 2a", label: "Nove consultas de puericultura até dois anos", weight: 20, category: "consultation" },
    { id: "C", shortLabel: "9 medidas peso/altura", label: "Nove datas com peso e altura", weight: 20, category: "measurement" },
    { id: "D", shortLabel: "2 visitas ACS ≤6m", label: "Duas visitas até seis meses, uma até o 30º dia", weight: 20, category: "visit", eapAutoCredit: true },
    { id: "E", shortLabel: "Vacinas em dia", label: "Séries de doses completas nos registros do PEC local", weight: 20, category: "vaccine" },
  ],
  C3: [
    { id: "A", shortLabel: "Pré-natal ≤12 sem", label: "Consulta de pré-natal até a 12ª semana", weight: 10, category: "consultation" },
    { id: "B", shortLabel: "7 consultas PN", label: "Sete consultas de pré-natal", weight: 9, category: "consultation" },
    { id: "C", shortLabel: "7 medidas PA", label: "Sete datas com pressão arterial registrada", weight: 9, category: "pressure" },
    { id: "D", shortLabel: "7 medidas peso/alt.", label: "Sete datas com peso e altura", weight: 9, category: "measurement" },
    { id: "E", shortLabel: "3 visitas ACS PN", label: "Três visitas após a primeira consulta do pré-natal", weight: 9, category: "visit", eapAutoCredit: true },
    { id: "F", shortLabel: "Vacina dTpa ≥20s", label: "dTpa registrada a partir da 20ª semana", weight: 9, category: "vaccine" },
    { id: "G", shortLabel: "Exames 1º trim.", label: "Testes ou exames para sífilis, HIV e hepatites B e C no 1º trimestre", weight: 9, category: "exam" },
    { id: "H", shortLabel: "Exames 3º trim.", label: "Testes ou exames para sífilis e HIV no 3º trimestre", weight: 9, category: "exam" },
    { id: "I", shortLabel: "Consulta puerpério", label: "Consulta puerperal até o 42º dia", weight: 9, category: "consultation" },
    { id: "J", shortLabel: "Visita ACS puerpério", label: "Visita puerperal até o 42º dia", weight: 9, category: "visit", eapAutoCredit: true },
    { id: "K", shortLabel: "Odonto gestação", label: "Atendimento odontológico qualificado na gestação", weight: 9, category: "dental" },
  ],
  C4: [
    { id: "consultation", shortLabel: "Consulta (6m)", label: "Consulta médica ou de enfermagem (6 meses)", weight: 20, category: "consultation" },
    { id: "pressure", shortLabel: "Pressão arterial (6m)", label: "Aferição da pressão arterial (6 meses)", weight: 15, category: "pressure" },
    { id: "anthropometry", shortLabel: "Peso e altura (12m)", label: "Peso e altura registrados no mesmo dia", weight: 15, category: "measurement" },
    { id: "visits", shortLabel: "2 visitas ACS (12m)", label: "Duas visitas de ACS/TACS com intervalo mínimo de 30 dias", weight: 20, category: "visit", eapAutoCredit: true },
    { id: "hemoglobin", shortLabel: "HbA1c (12m)", label: "Hemoglobina glicada solicitada ou avaliada", weight: 15, category: "exam" },
    { id: "feet", shortLabel: "Avaliação pés (12m)", label: "Avaliação dos pés", weight: 15, category: "feet" },
  ],
  C5: [
    { id: "consultation", shortLabel: "Consulta (6m)", label: "Consulta médica ou de enfermagem (6 meses)", weight: 25, category: "consultation" },
    { id: "pressure", shortLabel: "Pressão arterial (6m)", label: "Aferição da pressão arterial (6 meses)", weight: 25, category: "pressure" },
    { id: "anthropometry", shortLabel: "Peso e altura (12m)", label: "Peso e altura registrados no mesmo dia", weight: 25, category: "measurement" },
    { id: "visits", shortLabel: "2 visitas ACS (12m)", label: "Duas visitas de ACS/TACS com intervalo mínimo de 30 dias", weight: 25, category: "visit", eapAutoCredit: true },
  ],
  C6: [
    { id: "consultation", shortLabel: "Consulta (12m)", label: "Consulta médica ou de enfermagem (12 meses)", weight: 25, category: "consultation" },
    { id: "anthropometry", shortLabel: "Peso e altura (12m)", label: "Peso e altura registrados no mesmo dia", weight: 25, category: "measurement" },
    { id: "visits", shortLabel: "2 visitas ACS (12m)", label: "Duas visitas de ACS/TACS com intervalo mínimo de 30 dias", weight: 25, category: "visit", eapAutoCredit: true },
    { id: "influenza", shortLabel: "Vacina Influenza", label: "Dose anual de vacina contra influenza", weight: 25, category: "vaccine" },
  ],
  C7: [
    { id: "A", shortLabel: "Preventivo (25–64a)", label: "Rastreamento do colo do útero", weight: 20, category: "exam" },
    { id: "B", shortLabel: "Vacina HPV (9–14a)", label: "Vacinação contra HPV", weight: 30, category: "vaccine" },
    { id: "C", shortLabel: "Saúde sexual (14–69a)", label: "Saúde sexual e reprodutiva", weight: 30, category: "consultation" },
    { id: "D", shortLabel: "Mamografia (50–69a)", label: "Rastreamento de mama", weight: 20, category: "exam" },
  ],
};

export function getIndicatorPractices(code: string | undefined): readonly IndicatorPracticeDef[] {
  if (!code || !(code in INDICATOR_PRACTICES)) return [];
  return INDICATOR_PRACTICES[code as CarePracticeNominalCode];
}

export function isValidPracticeForIndicator(code: string | undefined, practiceId: string | undefined): boolean {
  if (!practiceId) return false;
  return getIndicatorPractices(code).some(item => item.id === practiceId);
}

export function scoreUnitForIndicator(code: string | undefined): "points" | "practices" {
  return code === "C7" ? "practices" : "points";
}

export function buildNominalPracticeItems(
  code: CarePracticeNominalCode,
  statuses: Readonly<Record<string, PracticeStatus>>,
  options?: { isEap?: boolean },
): NominalPracticeItem[] {
  return INDICATOR_PRACTICES[code].map(def => ({
    id: def.id,
    shortLabel: def.shortLabel,
    label: def.label,
    weight: def.weight,
    category: def.category,
    status: statuses[def.id] ?? "pending",
    ...(options?.isEap && def.eapAutoCredit ? { eapAutoCredit: true } : {}),
  }));
}
