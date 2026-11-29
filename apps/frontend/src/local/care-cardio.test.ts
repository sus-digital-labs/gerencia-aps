import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cardioNominalAvailability, cardioNominalKey, cardioNominalReasonText, cardioState,
} from "./care-cardio";
import { canOpenNominalForResult, nominalUnavailableTitle } from "./nominal-availability";

const base = {
  canNominal: true,
  nominalAllowed: true,
  primary: true,
  month: "2026-09",
  currentMonth: "2026-11",
} as const;

describe("seletor Diabetes/Hipertensão", () => {
  it("mantém C5 consultável quando C4 está indisponível", () => {
    const c4 = { status: "MISSING_REQUIRED_CRITERIA" } as const;
    const c5 = { status: "READY" } as const;
    expect(cardioNominalAvailability({ ...base, code: "C4", result: c4 })).toEqual({ open: false, reason: "NOT_READY" });
    expect(cardioNominalAvailability({ ...base, code: "C5", result: c5 })).toEqual({ open: true, reason: null });
    expect(cardioState(c4)).toBe("INSUFFICIENT");
    expect(cardioState(c5)).toBe("READY");
  });

  it("mantém C4 consultável quando C5 está vazio ou indisponível", () => {
    const c4 = { status: "READY" } as const;
    const c5 = { status: "NO_DATA" } as const;
    expect(cardioNominalAvailability({ ...base, code: "C4", result: c4 })).toEqual({ open: true, reason: null });
    expect(cardioNominalAvailability({ ...base, code: "C5", result: c5 })).toEqual({ open: false, reason: "NOT_READY" });
    expect(cardioState(c5)).toBe("EMPTY");
    expect(cardioNominalAvailability({ ...base, code: "C5", result: { status: "API_UNAVAILABLE" } }))
      .toEqual({ open: false, reason: "NOT_READY" });
  });

  it("distingue os seis estados sem converter falha em população vazia", () => {
    expect(cardioState(undefined)).toBe("PENDING");
    expect(cardioState({ status: "READY" })).toBe("READY");
    expect(cardioState({ status: "NO_DATA" })).toBe("EMPTY");
    expect(cardioState({ status: "MISSING_REQUIRED_CRITERIA" })).toBe("INSUFFICIENT");
    expect(cardioState({ status: "BLOCKED_BY_DATA_CONTRACT" })).toBe("BLOCKED");
    expect(cardioState({ status: "API_UNAVAILABLE" })).toBe("ERROR");
    expect(cardioNominalReasonText("NOT_READY", { status: "API_UNAVAILABLE" })).toBe("Consulta ao PEC indisponível");
    expect(cardioNominalReasonText("NOT_READY", { status: "NO_DATA" })).toBe("Sem registros elegíveis no recorte");
    expect(cardioNominalReasonText("NOT_READY", { status: "NO_DATA" })).not.toMatch(/saudável|sem pessoas/i);
  });

  it("explica competência aberta, perfil e unidade sem depender do outro indicador", () => {
    expect(cardioNominalAvailability({ ...base, code: "C5", result: { status: "READY" }, month: "2026-11" }))
      .toEqual({ open: false, reason: "OPEN_COMPETENCE" });
    expect(cardioNominalAvailability({ ...base, code: "C4", result: { status: "READY" }, canNominal: false }))
      .toEqual({ open: false, reason: "PROFILE" });
    expect(cardioNominalAvailability({ ...base, code: "C4", result: { status: "READY" }, nominalAllowed: false }))
      .toEqual({ open: false, reason: "UNIT" });
    expect(cardioNominalReasonText("OPEN_COMPETENCE")).toMatch(/competência encerrada/);
  });

  it("remonta a lista ao trocar equipe, competência ou indicador", () => {
    const scope = { team: { cnes: "1234567", ine: "0001" }, month: "2026-09" };
    const key = cardioNominalKey(scope, "C4");
    expect(key).toBe("1234567/0001/2026-09/C4");
    expect(cardioNominalKey(scope, "C5")).not.toBe(key);
    expect(cardioNominalKey({ ...scope, month: "2026-08" }, "C4")).not.toBe(key);
    expect(cardioNominalKey({ ...scope, team: { cnes: "7654321", ine: "0002" } }, "C4")).not.toBe(key);
  });

  it("só abre lista nominal de código nominal em competência encerrada", () => {
    expect(canOpenNominalForResult("C4", { status: "READY" }, "2026-09", "2026-11")).toBe(true);
    expect(canOpenNominalForResult("C5", { status: "READY" }, "2026-09", "2026-11")).toBe(true);
    expect(canOpenNominalForResult("C4", { status: "READY" }, "2026-11", "2026-11")).toBe(false);
    expect(canOpenNominalForResult("C4", { status: "NO_DATA" }, "2026-09", "2026-11")).toBe(false);
    expect(canOpenNominalForResult("B1", { status: "READY" }, "2026-09", "2026-11")).toBe(false);
    expect(nominalUnavailableTitle("BLOCKED_BY_DATA_CONTRACT")).toMatch(/contrato/);
  });

  it("mantém o seletor fora de qualquer condição de disponibilidade", () => {
    const source = readFileSync(new URL("./care-views.tsx", import.meta.url), "utf8");
    const selector = source.slice(source.indexOf("<TabsList"), source.indexOf("</TabsList>"));
    expect(selector).toContain("Diabetes · C4");
    expect(selector).toContain("Hipertensão · C5");
    expect(selector).not.toMatch(/availability|open|READY/);
    expect(source.indexOf("<TabsList")).toBeLessThan(source.indexOf("cardioNominalAvailability({"));
  });

  it("condiciona NominalTable a availability.open e preserva retry em API_UNAVAILABLE", () => {
    const source = readFileSync(new URL("./care-views.tsx", import.meta.url), "utf8");
    expect(source).toContain("{availability.open && scope.team ? (");
    expect(source).toContain("cardioNominalReasonText(availability.reason, result)");
    expect(source).toContain('result.status === "API_UNAVAILABLE"');
    expect(source).toContain("Tentar novamente");
  });
});
