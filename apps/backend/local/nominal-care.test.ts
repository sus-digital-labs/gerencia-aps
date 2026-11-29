import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryPECMock } = vi.hoisted(() => ({
  queryPECMock: vi.fn(),
}));

vi.mock("./pec-db", () => ({
  queryPEC: queryPECMock,
}));

import { loadMaternalContributions } from "./analytics/pec-maternal-care";
import { loadChronicContributions } from "./analytics/pec-chronic-care";
import { loadPreventiveContributions } from "./analytics/pec-preventive-care";

const scope = { cnes: "1234567", ine: "0000123456" };

describe("C2-C7 nominal care practice loaders", () => {
  beforeEach(() => {
    queryPECMock.mockReset();
  });

  it("maps C2 maternal-child practices, cohort stage, eapAutoCredit, and pagination", async () => {
    queryPECMock.mockResolvedValueOnce([
      {
        cutoff: "2026-08-31",
        covered_since: "2024-01-01",
        covered_through: "2026-08-31",
        assessed_on: "2026-08-31",
        team_type: "76",
        is_eap: true,
        team_qualified: true,
        unfiltered_total: 1,
        earliest_begins: "2025-10-01",
        excluded_records: 0,
        total: 1,
        name: "Crianca Teste",
        birth_date: "2025-10-01",
        mother_name: "Mae Teste",
        micro_area: "01",
        cohort_stage: "ongoing",
        points: 60,
        a: true,
        b: false,
        c: true,
        d: true,
        e: false,
      },
    ]);

    const page = await loadMaternalContributions({
      ...scope,
      code: "C2",
      month: "2026-08",
      currentMonth: "2026-09",
      page: 1,
      pageSize: 50,
    });

    expect(page.total).toBe(1);
    expect(page.sourceThrough).toBe("2026-08-31");
    expect(page.teamType).toBe("76");
    expect(page.eapAutoCredit).toBe(true);
    expect(page.hasNextPage).toBe(false);
    expect(page.rows[0]).toMatchObject({
      name: "Crianca Teste",
      numerator: 60,
      denominator: 100,
      cohortStage: "ongoing",
    });
    expect(page.rows[0]?.practices.map(p => [p.id, p.status, p.eapAutoCredit ?? false])).toEqual([
      ["A", "met", false],
      ["B", "pending", false],
      ["C", "met", false],
      ["D", "met", true],
      ["E", "pending", false],
    ]);
  });

  it("maps C4 chronic care practices, orders anthropometry before visits, and blocks insufficient sources with 412", async () => {
    await expect(loadChronicContributions({
      ...scope,
      code: "C4",
      month: "2025-09",
      page: 1,
      pageSize: 50,
      currentMonth: "2026-09",
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    queryPECMock.mockResolvedValueOnce([
      {
        cutoff: "2026-08-31",
        attendanceHistoryStarts: "2025-09-01",
        vaccinationCutoff: "2026-08-31",
        installedSigtapMonths: [],
        teamType: "70",
        unfiltered_eligible: 1,
        unverified_count: 0,
        total: 1,
        name: "Cidadao Diabetico",
        birth_date: "1975-05-10",
        mother_name: null,
        micro_area: "03",
        points: 55,
        consultation: true,
        pressure: true,
        visits: true,
        anthropometry: false,
        hemoglobin: false,
        feet: false,
        influenza: false,
      },
    ]);

    const page = await loadChronicContributions({
      ...scope,
      code: "C4",
      month: "2026-08",
      page: 1,
      pageSize: 50,
      currentMonth: "2026-09",
      practice: "hemoglobin",
      contribution: "pending",
    });

    expect(page.teamType).toBe("70");
    expect(page.eapAutoCredit).toBe(false);
    expect(page.rows[0]?.numerator).toBe(55);
    expect(page.rows[0]?.practices.map(p => [p.id, p.status])).toEqual([
      ["consultation", "met"],
      ["pressure", "met"],
      ["anthropometry", "pending"],
      ["visits", "met"],
      ["hemoglobin", "pending"],
      ["feet", "pending"],
    ]);

    // C6 sem corte vacinal até o fim da competência deve rejeitar com 412 PRECONDITION_FAILED
    queryPECMock.mockResolvedValueOnce([
      {
        cutoff: "2026-08-31",
        attendanceHistoryStarts: "2025-09-01",
        vaccinationCutoff: "2026-08-15",
        installedSigtapMonths: [],
        teamType: "70",
        unfiltered_eligible: 0,
        unverified_count: 0,
        total: 0,
        name: null,
      },
    ]);
    await expect(loadChronicContributions({
      ...scope,
      code: "C6",
      month: "2026-08",
      page: 1,
      pageSize: 50,
      currentMonth: "2026-09",
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("maps C7 preventive care practices, practiceSummary (20/30/30/20), and enforces source gates", async () => {
    queryPECMock.mockResolvedValueOnce([
      {
        individual_cutoff: "2026-08-31",
        procedure_cutoff: "2026-08-30",
        vaccine_cutoff: "2026-08-15",
        history_start: "2025-01-01",
        team_qualified: true,
        total_a: 10,
        met_a: 6,
        missing_sigtap_a: 0,
        total_b: 4,
        met_b: 2,
        missing_sigtap_b: 0,
        total_c: 20,
        met_c: 10,
        missing_sigtap_c: 0,
        total_d: 8,
        met_d: 4,
        missing_sigtap_d: 0,
        total: 1,
        name: "Mulher Exemplo",
        birth_date: "1990-04-12",
        mother_name: "Mae Exemplo",
        micro_area: "02",
        status_a: "pending",
        status_b: "not_applicable",
        status_c: "met",
        status_d: "not_applicable",
        met_count: 1,
        applicable_count: 2,
      },
    ]);

    await expect(loadPreventiveContributions({
      ...scope,
      month: "2026-08",
      page: 1,
      pageSize: 50,
      currentMonth: "2026-09",
      practice: "A",
      contribution: "pending",
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    queryPECMock.mockResolvedValueOnce([
      {
        individual_cutoff: "2026-08-31",
        procedure_cutoff: "2026-08-31",
        vaccine_cutoff: "2026-08-15",
        history_start: "2025-01-01",
        team_qualified: true,
        total_a: 10,
        met_a: 6,
        missing_sigtap_a: 0,
        total_b: 4,
        met_b: 2,
        missing_sigtap_b: 0,
        total_c: 20,
        met_c: 10,
        missing_sigtap_c: 0,
        total_d: 8,
        met_d: 4,
        missing_sigtap_d: 0,
        total: 1,
        name: "Mulher Exemplo",
        birth_date: "1990-04-12",
        mother_name: "Mae Exemplo",
        micro_area: "02",
        status_a: "pending",
        status_b: "not_applicable",
        status_c: "met",
        status_d: "not_applicable",
        met_count: 1,
        applicable_count: 2,
      },
    ]);

    const page = await loadPreventiveContributions({
      ...scope,
      month: "2026-08",
      page: 1,
      pageSize: 50,
      currentMonth: "2026-09",
      practice: "A",
      contribution: "pending",
    });

    expect(page.sourceThrough).toBe("2026-08-31");
    expect(page.practiceSummary).toEqual({
      A: { weight: 20, eligible: 10, met: 6 },
      B: { weight: 30, eligible: 4, met: 2 },
      C: { weight: 30, eligible: 20, met: 10 },
      D: { weight: 20, eligible: 8, met: 4 },
    });
    expect(page.rows[0]).toMatchObject({
      name: "Mulher Exemplo",
      numerator: 1,
      denominator: 2,
    });
    expect(page.rows[0]?.practices.map(p => [p.id, p.status])).toEqual([
      ["A", "pending"],
      ["B", "not_applicable"],
      ["C", "met"],
      ["D", "not_applicable"],
    ]);
  });
});
