import { describe, expect, it } from "vitest";
import { CARE_PRACTICE_NOMINAL_CODES } from "./aps-indicators";
import { CARE_GUIDANCE, getCareGuidance, getIndicatorGuidance, INDICATOR_GUIDANCE } from "./care-guidance";
import { FEEDBACK_TOPICS, findTopic, topicHref } from "./feedback-topics";
import { INDICATOR_PRACTICES } from "./indicator-practices";

describe("orientações de como resolver as pendências", () => {
  it("cobre todas as boas práticas de C2 a C7", () => {
    for (const code of CARE_PRACTICE_NOMINAL_CODES) {
      const expected = INDICATOR_PRACTICES[code].map(item => item.id).sort();
      const registered = CARE_GUIDANCE[code].map(item => item.practice).sort();
      expect(registered).toEqual(expected);
    }
  });

  it("marca visita domiciliar só nas práticas de visita", () => {
    for (const code of CARE_PRACTICE_NOMINAL_CODES) {
      for (const practice of INDICATOR_PRACTICES[code]) {
        const guidance = getCareGuidance(code, practice.id);
        expect(guidance?.steps.length).toBeGreaterThan(1);
        expect(Boolean(guidance?.visit)).toBe(practice.category === "visit");
      }
    }
  });

  it("traz a orientação geral de cada indicador", () => {
    for (const code of CARE_PRACTICE_NOMINAL_CODES) {
      expect(getIndicatorGuidance(code)?.steps.length).toBeGreaterThan(0);
      expect(INDICATOR_GUIDANCE[code].summary.length).toBeGreaterThan(20);
    }
    expect(getCareGuidance("C9", "A")).toBeUndefined();
  });
});

describe("temas do Feedback espelhando o legado", () => {
  it("mantém os sete temas de eSF/eAP com endereços únicos", () => {
    const primary = FEEDBACK_TOPICS.primary;
    expect(primary.map(item => item.title)).toEqual([
      "Mais acesso", "Desenvolvimento infantil", "Gestantes puérperas", "Pessoa diabética",
      "Pessoa hipertensa", "Pessoa idosa", "Saúde mulher",
    ]);
    const hrefs = primary.map(item => topicHref("primary", item.slug));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(findTopic("primary", "saude-da-mulher")?.code).toBe("C7");
    expect(findTopic("primary", "inexistente")).toBeUndefined();
  });
});
