import { describe, expect, it } from "vitest";
import { classifyCareReasonAction, selectPrimaryAction } from "./acs-active-search";

describe("acs-active-search (busca ativa unificada)", () => {
  it("nunca recomenda visita domiciliar para C7 ou para equipes eAP (tipo 76)", () => {
    expect(classifyCareReasonAction({ code: "C7", pendingPracticeIds: ["A", "B", "C", "D"], teamType: "70" })).toBe("guidance");
    expect(classifyCareReasonAction({ code: "C2", pendingPracticeIds: ["D"], teamType: "76" })).toBe("clinical_referral");
    expect(classifyCareReasonAction({ code: "C4", pendingPracticeIds: ["D"], teamType: "76" })).toBe("clinical_referral");
    expect(classifyCareReasonAction({ code: "C7", pendingPracticeIds: ["A"], teamType: "76" })).toBe("guidance");
  });

  it("recomenda visita domiciliar em eSF (tipo 70) quando ha pratica D pendente em C2-C6", () => {
    expect(classifyCareReasonAction({ code: "C2", pendingPracticeIds: ["D"], teamType: "70" })).toBe("visit");
    expect(classifyCareReasonAction({ code: "C5", pendingPracticeIds: ["D", "A"], teamType: "70" })).toBe("visit");
    expect(classifyCareReasonAction({ code: "C5", pendingPracticeIds: ["A", "B"], teamType: "70" })).toBe("clinical_referral");
  });

  it("prioriza a acao consolidada respeitando a restricao da equipe eAP", () => {
    const reasons = [
      { origin: "care" as const, code: "C7" as const, label: "C7", actionKind: "guidance" as const, detail: "Preventivo" },
      { origin: "registry" as const, code: "CAD" as const, label: "Cadastro", actionKind: "registry_review" as const, detail: "CI >24m" },
    ];
    expect(selectPrimaryAction(reasons, "70")).toBe("registry_review");
    expect(selectPrimaryAction(reasons, "76")).toBe("registry_review");
    expect(selectPrimaryAction([
      { origin: "care", code: "C4", label: "C4", actionKind: "visit", detail: "Visita" },
      { origin: "registry", code: "CAD", label: "Cadastro", actionKind: "registry_review", detail: "CI >24m" },
    ], "76")).toBe("registry_review");
  });
});
