import { describe, expect, it } from "vitest";
import { SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE, sigtapArchiveDigests, sigtapCompatibilityParameter, sigtapProcedureRanges } from "./pec-preventive-sigtap";

describe("SIGTAP: dados separados do código", () => {
  it("mantém as faixas, as competências e os digests do arquivo original", () => {
    expect(sigtapProcedureRanges).toHaveLength(1431);
    expect(sigtapArchiveDigests).toHaveLength(63);
    expect([SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE]).toEqual(["202106", "202608"]);
    expect(sigtapProcedureRanges[0]).toEqual(["0101040024", "223119", "202106", "202608"]);
  });

  it("gera o mesmo parâmetro de compatibilidade das consultas", () => {
    const parameter = JSON.parse(sigtapCompatibilityParameter(["0301100039"]));
    expect(parameter).toContainEqual({ code: "0301100039", cbo: "322420", first_month: "202106", last_month: "202608" });
    expect(parameter.every((item: { code: string }) => item.code === "0301100039")).toBe(true);
  });

  it("confirma que 0201020084 não possui restrição de CBO em sigtap.json fiel ao rl_procedimento_ocupacao DATASUS/PEC", () => {
    const parameter = JSON.parse(sigtapCompatibilityParameter(["0201020084"]));
    expect(parameter).toEqual([]);
  });
});
