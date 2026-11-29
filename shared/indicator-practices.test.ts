import { describe, expect, it } from "vitest";
import { CARE_PRACTICE_NOMINAL_CODES, isCarePracticeNominalCode, NOMINAL_METRIC_CODES } from "./aps-indicators";
import {
  buildNominalPracticeItems,
  getIndicatorPractices,
  INDICATOR_PRACTICES,
  isValidPracticeForIndicator,
  scoreUnitForIndicator,
} from "./indicator-practices";

describe("shared indicator practices catalog", () => {
  it("registers all C2-C7 codes in NOMINAL_METRIC_CODES", () => {
    for (const code of CARE_PRACTICE_NOMINAL_CODES) {
      expect(NOMINAL_METRIC_CODES).toContain(code);
      expect(isCarePracticeNominalCode(code)).toBe(true);
      expect(INDICATOR_PRACTICES[code].length).toBeGreaterThan(0);
    }
    expect(isCarePracticeNominalCode("C1")).toBe(false);
    expect(isCarePracticeNominalCode("CVAT1")).toBe(false);
  });

  it("sums practice weights to 100 points for each indicator C2-C7", () => {
    for (const code of CARE_PRACTICE_NOMINAL_CODES) {
      const totalWeight = getIndicatorPractices(code).reduce((sum, item) => sum + item.weight, 0);
      expect(totalWeight).toBe(100);
    }
  });

  it("validates practice identifiers per indicator code", () => {
    expect(isValidPracticeForIndicator("C2", "A")).toBe(true);
    expect(isValidPracticeForIndicator("C2", "F")).toBe(false);
    expect(isValidPracticeForIndicator("C4", "hemoglobin")).toBe(true);
    expect(isValidPracticeForIndicator("C5", "hemoglobin")).toBe(false);
    expect(isValidPracticeForIndicator("C7", "D")).toBe(true);
    expect(isValidPracticeForIndicator("C7", "Z")).toBe(false);
    expect(isValidPracticeForIndicator("C1", "A")).toBe(false);
    expect(scoreUnitForIndicator("C4")).toBe("points");
    expect(scoreUnitForIndicator("C7")).toBe("practices");
  });

  it("builds nominal practice items with pending fallback", () => {
    const items = buildNominalPracticeItems("C7", { A: "met", B: "not_applicable", C: "incomplete" });
    expect(items.map(item => [item.id, item.status])).toEqual([
      ["A", "met"],
      ["B", "not_applicable"],
      ["C", "incomplete"],
      ["D", "pending"],
    ]);
  });

  it("orders anthropometry (C) before visits (D) in C4/C5 and propagates eapAutoCredit only for eAP", () => {
    expect(getIndicatorPractices("C4").map(p => p.id)).toEqual([
      "consultation", "pressure", "anthropometry", "visits", "hemoglobin", "feet",
    ]);
    expect(getIndicatorPractices("C5").map(p => p.id)).toEqual([
      "consultation", "pressure", "anthropometry", "visits",
    ]);

    const esfItems = buildNominalPracticeItems("C4", { visits: "met" }, { isEap: false });
    expect(esfItems.find(p => p.id === "visits")?.eapAutoCredit).toBeUndefined();

    const eapItems = buildNominalPracticeItems("C4", { visits: "met" }, { isEap: true });
    expect(eapItems.find(p => p.id === "visits")?.eapAutoCredit).toBe(true);
    expect(eapItems.find(p => p.id === "anthropometry")?.eapAutoCredit).toBeUndefined();
  });
});
