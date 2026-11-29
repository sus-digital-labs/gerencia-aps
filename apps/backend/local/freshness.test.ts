import { beforeEach, describe, expect, it, vi } from "vitest";

const queryPECMock = vi.fn();

vi.mock("./pec-db", () => ({
  queryPEC: (...args: unknown[]) => queryPECMock(...args),
}));

describe("Atualidade dos dados do PEC", () => {
  beforeEach(() => {
    vi.resetModules();
    queryPECMock.mockReset();
  });

  it("mede o atraso entre a origem mais recente e o último dia processado", async () => {
    const { freshnessFrom } = await import("./freshness");
    const value = freshnessFrom(
      {
        factsThrough: "2026-09-24",
        processedAt: "2026-09-25T00:16",
        lastRun: null,
        lastCompletedAt: null,
        formsThrough: "2026-11-27T09:12",
        attendancesThrough: "2026-11-27T09:43",
      },
      "x",
    );
    expect(value.lagDays).toBe(64);
    expect(value.stale).toBe(true);
  });

  it("aplica corte de atraso em > 2 dias, clamping >= 0 e protege datas inválidas ou ausentes", async () => {
    const { freshnessFrom } = await import("./freshness");
    const twoDays = freshnessFrom({
      factsThrough: "2026-11-25",
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(twoDays.lagDays).toBe(2);
    expect(twoDays.stale).toBe(false);

    const threeDays = freshnessFrom({
      factsThrough: "2026-11-24",
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(threeDays.lagDays).toBe(3);
    expect(threeDays.stale).toBe(true);

    const overThirty = freshnessFrom({
      factsThrough: "2026-10-01",
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(overThirty.lagDays).toBe(57);
    expect(overThirty.stale).toBe(true);

    const clamped = freshnessFrom({
      factsThrough: "2026-11-28",
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(clamped.lagDays).toBe(0);
    expect(clamped.stale).toBe(false);

    const missing = freshnessFrom({
      factsThrough: null,
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(missing.lagDays).toBeNull();
    expect(missing.stale).toBe(false);

    const invalidDate = freshnessFrom({
      factsThrough: "data-invalida",
      processedAt: null,
      lastRun: null,
      lastCompletedAt: null,
      formsThrough: "2026-11-27T08:00",
      attendancesThrough: null,
    });
    expect(invalidDate.lagDays).toBeNull();
    expect(invalidDate.stale).toBe(false);
  });

  it("lê a rodada noturna concluída, interrompida ou sem conclusão e descarta formatos inesperados", async () => {
    const { processingRunFrom } = await import("./freshness");
    expect(processingRunFrom('{"startedAt" : "2026-11-27T00:02", "completedAt" : null, "interruptedStage" : "Carga dos cadastros"}'))
      .toEqual({ startedAt: "2026-11-27T00:02", completedAt: null, interruptedStage: "Carga dos cadastros" });
    expect(processingRunFrom('{"startedAt":"2026-09-08T00:00","completedAt":"2026-09-08T00:21","interruptedStage":"  "}'))
      .toEqual({ startedAt: "2026-09-08T00:00", completedAt: "2026-09-08T00:21", interruptedStage: null });
    expect(processingRunFrom('{"startedAt":"2026-11-28T00:02","completedAt":null,"interruptedStage":null}'))
      .toEqual({ startedAt: "2026-11-28T00:02", completedAt: null, interruptedStage: null });
    expect(processingRunFrom(null)).toBeNull();
    expect(processingRunFrom("não é json")).toBeNull();
    expect(processingRunFrom('{"completedAt":"2026-09-08T00:21"}')).toBeNull();
  });

  it("executa loadPecFreshness com SQL compatível com PG 9.6, em 6 consultas e cacheia sucesso", async () => {
    const { loadPecFreshness } = await import("./freshness");
    queryPECMock.mockImplementation(async (sql: string) => {
      if (sql.includes("tb_fat_visita_domiciliar")) return [{ value: "2026-09-20" }];
      if (sql.includes("tb_fat_atendimento_individual")) return [{ value: "2026-09-24" }];
      if (sql.includes("tb_relatorio_processamento")) return [{ value: "2026-09-25T00:16" }];
      if (sql.includes("tb_cds_ficha_visita_domiciliar")) return [{ value: "2026-11-27T18:36" }];
      if (sql.includes("tb_atend")) return [{ value: "2026-11-28T12:41" }];
      if (sql.includes("tb_dado_rel_processamento")) {
        return [{
          value: JSON.stringify({
            lastRun: { startedAt: "2026-11-28T00:02", completedAt: null, interruptedStage: "Carga dos cadastros" },
            lastCompletedAt: "2026-09-08T00:02",
          }),
        }];
      }
      throw new Error(`SQL inesperado: ${sql}`);
    });

    const first = await loadPecFreshness();
    expect(first.factsThrough).toBe("2026-09-24");
    expect(first.processedAt).toBe("2026-09-25T00:16");
    expect(first.formsThrough).toBe("2026-11-27T18:36");
    expect(first.attendancesThrough).toBe("2026-11-28T12:41");
    expect(first.lastRun).toEqual({
      startedAt: "2026-11-28T00:02",
      completedAt: null,
      interruptedStage: "Carga dos cadastros",
    });
    expect(first.lastCompletedAt).toBe("2026-09-08T00:02");
    expect(first.lagDays).toBe(65);
    expect(first.stale).toBe(true);

    expect(queryPECMock).toHaveBeenCalledTimes(6);
    const sqls = queryPECMock.mock.calls.map(call => String(call[0]));
    expect(sqls.filter(s => s.includes("tb_fat_")).every(s => s.includes("co_dim_tempo >= 19000101"))).toBe(true);
    expect(sqls.find(s => s.includes("tb_relatorio_processamento"))).toContain("AT TIME ZONE 'America/Bahia'");
    expect(sqls.find(s => s.includes("tb_cds_ficha_visita_domiciliar"))).toContain("AT TIME ZONE 'America/Bahia'");
    expect(sqls.find(s => s.includes("tb_atend"))).toContain("AT TIME ZONE 'America/Bahia'");

    // Segunda chamada usa cache em sucesso.
    const second = await loadPecFreshness();
    expect(second.factsThrough).toBe("2026-09-24");
    expect(queryPECMock).toHaveBeenCalledTimes(6);
  });

  it("preserva factsThrough/lagDays em falha parcial e não cacheia falha transitória", async () => {
    const { loadPecFreshness } = await import("./freshness");
    let failRelatorio = true;
    queryPECMock.mockImplementation(async (sql: string) => {
      if (sql.includes("tb_fat_visita_domiciliar")) return [{ value: "2026-11-20" }];
      if (sql.includes("tb_fat_atendimento_individual")) return [{ value: "2026-11-22" }];
      if (sql.includes("tb_relatorio_processamento")) {
        if (failRelatorio) throw new Error("timeout");
        return [{ value: "2026-11-23T01:00" }];
      }
      if (sql.includes("tb_cds_ficha_visita_domiciliar")) return [{ value: "2026-11-28T09:00" }];
      if (sql.includes("tb_atend")) return [{ value: "2026-11-28T10:00" }];
      if (sql.includes("tb_dado_rel_processamento")) return [{ value: null }];
      return [];
    });

    const partial = await loadPecFreshness();
    expect(partial.factsThrough).toBe("2026-11-22");
    expect(partial.processedAt).toBeNull();
    expect(partial.lagDays).toBe(6);
    expect(partial.stale).toBe(true);
    expect(queryPECMock).toHaveBeenCalledTimes(6);

    // Como houve falha parcial, a chamada seguinte não usa cache e recupera após normalização.
    failRelatorio = false;
    const recovered = await loadPecFreshness();
    expect(recovered.processedAt).toBe("2026-11-23T01:00");
    expect(queryPECMock).toHaveBeenCalledTimes(12);
  });

  it("não cacheia falha total (503) e recupera na chamada seguinte; aceita banco sem fatos sem erro", async () => {
    const { loadPecFreshness } = await import("./freshness");
    let failAll = true;
    queryPECMock.mockImplementation(async () => {
      if (failAll) throw new Error("db down");
      return [{ value: null }];
    });

    await expect(loadPecFreshness()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(queryPECMock).toHaveBeenCalledTimes(6);

    failAll = false;
    const emptyOk = await loadPecFreshness();
    expect(emptyOk.factsThrough).toBeNull();
    expect(emptyOk.lagDays).toBeNull();
    expect(emptyOk.stale).toBe(false);
    expect(queryPECMock).toHaveBeenCalledTimes(12);
  });
});
