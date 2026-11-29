import { describe, expect, it } from "vitest";
import {
  CARE_LINE_CODES, CARE_LINE_STATE_LABELS, TERRITORIAL_AXIS_LABELS,
  classifyCareLineState, classifyTerritorialAxis,
} from "./territorial-classification";

describe("territorial-classification (modelo de dois eixos)", () => {
  it("classifica o Eixo A (vínculo/cadastro/acompanhamento) de forma independente do Eixo B", () => {
    expect(classifyTerritorialAxis({ individualCurrent: true, householdCurrent: true, tracked: true })).toBe("ter_updated_tracked");
    expect(classifyTerritorialAxis({ individualCurrent: true, householdCurrent: true, tracked: false })).toBe("ter_updated_untracked");
    expect(classifyTerritorialAxis({ individualCurrent: true, householdCurrent: false, tracked: true })).toBe("ter_outdated_incomplete");
    expect(classifyTerritorialAxis({ individualCurrent: false, householdCurrent: true, tracked: null })).toBe("ter_outdated_incomplete");
    expect(TERRITORIAL_AXIS_LABELS.ter_updated_tracked).toMatch(/acompanhado/i);
  });

  it("cobre os estados de linhas de cuidado C2-C7 sem reduzir a apenas 1 etiqueta", () => {
    expect(CARE_LINE_CODES).toEqual(["C2", "C3", "C4", "C5", "C6", "C7"]);
    expect(classifyCareLineState({ numerator: 100, denominator: 100 })).toBe("eligible_met");
    expect(classifyCareLineState({ numerator: 40, denominator: 100 })).toBe("eligible_partial");
    expect(classifyCareLineState({ numerator: 0, denominator: 100 })).toBe("eligible_pending");
    expect(classifyCareLineState({ numerator: 0, denominator: 0 })).toBe("insufficient_evidence");
    expect(Object.keys(CARE_LINE_STATE_LABELS)).toEqual([
      "eligible_met",
      "eligible_partial",
      "eligible_pending",
      "not_eligible",
      "insufficient_evidence",
      "source_unavailable",
    ]);
  });
});
