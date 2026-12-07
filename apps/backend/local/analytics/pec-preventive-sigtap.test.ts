import { describe, expect, it } from "vitest";
import { SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE, sigtapArchiveDigests, sigtapCompatibilityParameter, sigtapProcedureRanges } from "./pec-preventive-sigtap";

describe("SIGTAP: dados separados do código", () => {
  it("mantém as faixas, as competências e os digests do arquivo original", () => {
    expect(sigtapProcedureRanges).toHaveLength(1495);
    expect(sigtapArchiveDigests).toHaveLength(66);
    expect([SIGTAP_FIRST_COMPETENCE, SIGTAP_LAST_COMPETENCE]).toEqual(["202106", "202611"]);
    expect(sigtapProcedureRanges[0]).toEqual(["0101040024", "223119", "202106", "202611"]);
    expect(sigtapArchiveDigests.slice(-3).map(([month]) => month)).toEqual(["202609", "202610", "202611"]);
    expect(sigtapArchiveDigests.at(-1)).toEqual([
      "202611", "TabelaUnificada_202611_v2611051737.zip",
      "06c074c360b0d3cdb814f19a3cdb169d9456946ba691a117982fb495505dad45",
    ]);
  });

  it("gera o mesmo parâmetro de compatibilidade das consultas", () => {
    const parameter = JSON.parse(sigtapCompatibilityParameter(["0301100039"]));
    expect(parameter).toContainEqual({ code: "0301100039", cbo: "322420", first_month: "202106", last_month: "202611" });
    expect(parameter.every((item: { code: string }) => item.code === "0301100039")).toBe(true);
  });

  it("confirma que 0201020084 não possui restrição de CBO em sigtap.json fiel ao rl_procedimento_ocupacao DATASUS/PEC", () => {
    const parameter = JSON.parse(sigtapCompatibilityParameter(["0201020084"]));
    expect(parameter).toEqual([]);
  });
});
