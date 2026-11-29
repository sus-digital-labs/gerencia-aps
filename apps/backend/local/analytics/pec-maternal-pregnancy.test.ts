import { describe, expect, it } from "vitest";
import { pregnancyCareCtes, pregnancyCareNominalQuery, pregnancyCareQuery } from "./pec-maternal-pregnancy";

// Contrato estrutural da CTE de produção. O comportamento é exercitado de verdade em
// pec-maternal-pregnancy.pg96.test.ts, contra PostgreSQL 9.6 sintético.
function lateralBlock(name: string) {
  const start = pregnancyCareCtes.indexOf(`LEFT JOIN LATERAL (`, pregnancyCareCtes.indexOf("resolved_prenatal AS"));
  const marker = `) ${name} ON `;
  const end = pregnancyCareCtes.indexOf(marker);
  expect(end).toBeGreaterThan(start);
  return pregnancyCareCtes.slice(start, end);
}

describe("C3 · contrato da seleção de DUM na CTE de produção", () => {
  for (const name of ["med_dum", "eco_dum", "fat_dum"]) {
    it(`${name}: valida o candidato antes do ORDER BY/LIMIT 1`, () => {
      const block = lateralBlock(name);
      const limit = block.lastIndexOf("LIMIT 1");
      expect(limit).toBeGreaterThan(0);
      const before = block.slice(0, limit);
      expect(before).toContain("candidate.dum BETWEEN v.birth AND v.assessed_on");
      expect(before).toContain("(v.outcome IS NULL OR candidate.dum <= v.outcome)");
      // A ordenação antiga (ex.: "(dd.dt_registro IS NOT NULL) DESC, dt.dt_registro DESC") só pode
      // aparecer depois da validação temporal, nunca antes dela.
      const order = before.indexOf("ORDER BY candidate.");
      expect(order).toBeGreaterThan(before.indexOf("WHERE candidate.dum BETWEEN"));
    });
  }

  it("sentinela 30001231 continua excluída da fonte de fatos", () => {
    expect(pregnancyCareCtes).toContain("f.co_dim_tempo_dum <> 30001231");
  });

  it("candidate_episodes mantém a janela do contrato antes de formar a coorte", () => {
    const candidate = pregnancyCareCtes.slice(pregnancyCareCtes.indexOf("candidate_episodes AS"));
    expect(candidate).toContain("dum BETWEEN birth AND assessed_on");
    expect(candidate).toContain("(outcome IS NULL OR outcome BETWEEN dum AND assessed_on)");
  });

  it("a consulta principal e a nominal continuam usando a mesma CTE", () => {
    expect(pregnancyCareQuery.startsWith(pregnancyCareCtes)).toBe(true);
    expect(pregnancyCareNominalQuery.startsWith(pregnancyCareCtes)).toBe(true);
    expect(pregnancyCareNominalQuery).toContain("FROM pregnancy_observations");
  });
});
