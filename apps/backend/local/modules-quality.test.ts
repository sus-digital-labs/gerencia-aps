import { describe, expect, it } from "vitest";
import { qualityListRequestSchema } from "./modules-quality";
import { feedbackQuerySchema } from "./feedback-queries";

describe("modules-quality & condicoes schemas (Fase 5)", () => {
  it("aceita todas as novas visões de qualidade cadastral e valida faixa etária", () => {
    for (const kind of ["no-team", "invalid-team", "last-attendance", "post-death", "area-divergence", "age-calculator"] as const) {
      const parsed = qualityListRequestSchema.safeParse({ cnes: "2402750", ine: "0000181498", kind });
      expect(parsed.success, kind).toBe(true);
    }
    expect(qualityListRequestSchema.safeParse({ cnes: "2402750", ine: "0000181498", kind: "search", term: "ab" }).success).toBe(false);
    expect(qualityListRequestSchema.safeParse({
      cnes: "2402750", ine: "0000181498", kind: "age-calculator", minAge: 60, maxAge: 10,
    }).success).toBe(false);
    expect(qualityListRequestSchema.safeParse({
      cnes: "2402750", ine: "0000181498", kind: "age-calculator", minAge: 25, maxAge: 64, sex: "F",
    }).success).toBe(true);
  });

  it("permite filtrar condicoes por ci_missing e no_condition_marked", () => {
    expect(feedbackQuerySchema.safeParse({
      cnes: "2402750", ine: "0000181498", start: "2026-08-01", end: "2026-08-31", condition: "ci_missing",
    }).success).toBe(true);
    expect(feedbackQuerySchema.safeParse({
      cnes: "2402750", ine: "0000181498", start: "2026-08-01", end: "2026-08-31", condition: "no_condition_marked",
    }).success).toBe(true);
  });
});
