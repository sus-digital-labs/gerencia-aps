import { describe, expect, it } from "vitest";
import { quadrimestreForMonth, summarizeQuadrimestreForIndicator } from "./aps-quadrimestre";

describe("aps-quadrimestre (agregacao metodologica NT 08/2026)", () => {
  it("identifica corretamente Q1, Q2 e Q3 a partir da competencia", () => {
    expect(quadrimestreForMonth("2026-08")).toMatchObject({
      id: "2026-Q2",
      months: ["2026-05", "2026-06", "2026-07", "2026-08"],
      closingMonth: "2026-08",
    });
    expect(quadrimestreForMonth("2026-10")).toMatchObject({
      id: "2026-Q3",
      months: ["2026-09", "2026-10", "2026-11", "2026-12"],
      closingMonth: "2026-12",
    });
  });

  it("bloqueia quadrimestre em andamento sem fazer media de meses parciais", () => {
    const res = summarizeQuadrimestreForIndicator(
      "C1",
      [{ referenceMonth: "2026-09", status: "READY", unit: "percent", numerator: 50, denominator: 100, value: 50 }],
      "2026-10",
      "2026-11",
    );
    expect(res?.status).toBe("INCOMPLETE_QUARTER");
  });

  it("usa numerador/denominador ponderados em C1 em vez de media simples dos percentuais mensais", () => {
    const history = [
      { referenceMonth: "2026-05", status: "READY", unit: "percent" as const, numerator: 1, denominator: 10, value: 10 },
      { referenceMonth: "2026-06", status: "READY", unit: "percent" as const, numerator: 1, denominator: 10, value: 10 },
      { referenceMonth: "2026-07", status: "READY", unit: "percent" as const, numerator: 1, denominator: 10, value: 10 },
      { referenceMonth: "2026-08", status: "READY", unit: "percent" as const, numerator: 90, denominator: 100, value: 90 },
    ];
    // Média simples daria (10+10+10+90)/4 = 30%. Ponderação correta = 93 / 130 = 71.538...%
    const res = summarizeQuadrimestreForIndicator("C1", history, "2026-08", "2026-09");
    expect(res?.status).toBe("READY");
    if (res?.status === "READY") {
      expect(res.numerator).toBe(93);
      expect(res.denominator).toBe(130);
      expect(res.value).toBeCloseTo((93 / 130) * 100, 3);
    }
  });

  it("usa o fechamento de agosto para C4 e bloqueia C1 se faltar algum mes do quadrimestre", () => {
    const incomplete = summarizeQuadrimestreForIndicator(
      "C1",
      [{ referenceMonth: "2026-08", status: "READY", unit: "percent", numerator: 60, denominator: 100, value: 60 }],
      "2026-08",
      "2026-09",
    );
    expect(incomplete?.status).toBe("UNAVAILABLE");

    const c4 = summarizeQuadrimestreForIndicator(
      "C4",
      [{ referenceMonth: "2026-08", status: "READY", unit: "percent", numerator: 42, denominator: 80, value: 52.5, concept: "bom" }],
      "2026-08",
      "2026-09",
    );
    expect(c4?.status).toBe("READY");
    if (c4?.status === "READY") {
      expect(c4.value).toBe(52.5);
    }
  });
});
