import { describe, expect, it } from "vitest";
import { buildFinancialSummary, normalizePortariaBand } from "./aps-financial";

describe("aps-financial (Portaria GM/MS 3.493/2024 sem estimativa artificial)", () => {
  it("classifica faixas sem inventar ou zerar valores em reais quando faltam parametros", () => {
    const report = buildFinancialSummary({
      hasSiapsComplements: false,
      indicators: [
        { code: "C1", name: "Mais Acesso", status: "READY", value: 65, concept: "bom" },
        { code: "C4", name: "Diabetes", status: "READY", value: 82, concept: "ótimo" },
        { code: "C7", name: "Mulher", status: "MISSING_REQUIRED_CRITERIA", value: null, concept: null },
      ],
    });
    expect(report.estimationStatus).toBe("BLOCKED_MISSING_PARAMETERS");
    expect(report.bandCounts).toEqual({
      ótimo: 1,
      bom: 1,
      suficiente: 0,
      regular: 0,
      unavailable: 1,
    });
    expect(report.missingParameters.length).toBeGreaterThanOrEqual(3);
    for (const component of report.components) {
      expect(component.amountBrl).toBeNull();
    }
    expect(normalizePortariaBand("Otimo")).toBe("ótimo");
  });
});
