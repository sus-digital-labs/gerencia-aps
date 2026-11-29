import { describe, expect, it } from "vitest";
import { ceoGroupOf, ceoGoals, ceoProcedures, summarizeCeoGoals, type CeoRow } from "./ceo";

const row = (code: string, quantity: number, specialNeeds: boolean | null = false): CeoRow =>
  ({ code, name: null, cbo: "223208", cboName: null, professional: "Profissional sintético", specialNeeds, quantity });

describe("Meta do CEO", () => {
  it("usa as listas e metas da Portaria 1.464/2011", () => {
    expect(ceoGoals.I).toEqual({ basicos: 80, periodontia: 60, endodontia: 35, cirurgia: 80 });
    expect(ceoGoals.III.cirurgia).toBe(170);
    expect(Object.values(ceoProcedures).map(list => list.length)).toEqual([14, 5, 8, 41]);
    expect(new Set(Object.values(ceoProcedures).flat()).size).toBe(68);
    expect(ceoGroupOf("0414020138")).toBe("basicos");
    expect(ceoGroupOf("0414020278")).toBe("cirurgia");
    expect(ceoGroupOf("0307030059")).toBeNull();
  });

  it("conta básicos apenas de pacientes com necessidades especiais e exige metade restauradora", () => {
    const { goals, basicWithoutFlag, outsideList } = summarizeCeoGoals([
      row("0307010040", 40, true), row("0414020138", 40, true), row("0414020138", 9, false),
      row("0101020090", 3, null), row("0307030059", 12), row("0301010030", 38),
    ], "I");
    const basic = goals.find(goal => goal.group === "basicos")!;
    expect(basic).toMatchObject({ produced: 80, specialNeeds: 80, share: { produced: 40, required: 40, reached: true }, reached: true });
    expect(basicWithoutFlag).toBe(12);
    expect(outsideList).toBe(12);
  });

  it("exige 20% da endodontia em dentes com três ou mais raízes", () => {
    const short = summarizeCeoGoals([row("0307020061", 30), row("0307020053", 6)], "I").goals
      .find(goal => goal.group === "endodontia")!;
    expect(short).toMatchObject({ produced: 36, share: { produced: 6, required: 7, reached: false }, reached: false });
    const met = summarizeCeoGoals([row("0307020061", 28), row("0307020096", 7)], "I").goals
      .find(goal => goal.group === "endodontia")!;
    expect(met.reached).toBe(true);
    const surgery = summarizeCeoGoals([row("0414020278", 79)], "I").goals.find(goal => goal.group === "cirurgia")!;
    expect(surgery).toMatchObject({ produced: 79, reached: false });
  });
});
