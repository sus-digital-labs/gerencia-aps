import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { agendaPeriod, createAgendaStore } from "./visit-agenda-store";

const scope = { cnes: "0000001", ine: "0000000001" };
const otherScope = { cnes: "0000002", ine: "0000000002" };
const appointment = { ...scope, date: "2026-12-01", time: "09:00", durationMinutes: 30, workerId: "1", recipientId: "2" };
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "gerencia-aps-test-agenda-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true });
});

describe("Agenda privada de visitas do SUS Analytics Web", () => {
  it("persiste somente no armazenamento local privado e consulta por dia ou mês", () => {
    const store = createAgendaStore(directory);
    const range = agendaPeriod("2026-12");
    expect(store.list(scope, range)).toEqual([]);
    expect(existsSync(join(directory, "agenda-visitas.sqlite"))).toBe(false);

    const { id, revision } = store.schedule(appointment);
    expect(statSync(join(directory, "agenda-visitas.sqlite")).mode & 0o777).toBe(0o600);
    expect(createAgendaStore(directory).list(scope, range)).toEqual([{
      id, revision, date: "2026-12-01", time: "09:00", durationMinutes: 30,
      workerId: "1", recipientId: "2", status: "SCHEDULED",
    }]);
    expect(store.list(scope, agendaPeriod("2026-12", "2026-12-02"))).toEqual([]);
    expect(store.list(otherScope, range)).toEqual([]);
    expect(() => store.cancel({ ...otherScope, id, revision })).toThrow(expect.objectContaining({ kind: "NOT_FOUND" }));
  });

  it("detecta intervalos sobrepostos do ACS ou morador, inclusive na virada de dia", () => {
    const store = createAgendaStore(directory);
    store.schedule({ ...appointment, time: "23:50" });
    const followingDay = { ...appointment, date: "2026-12-02", time: "00:10" };
    expect(() => store.schedule({ ...followingDay, recipientId: "3" }))
      .toThrow(expect.objectContaining({ kind: "CONFLICT" }));
    expect(() => store.schedule({ ...followingDay, workerId: "3" }))
      .toThrow(expect.objectContaining({ kind: "CONFLICT" }));
    expect(() => store.schedule({ ...followingDay, time: "00:20" })).not.toThrow();
  });

  it("atualiza pela revisão e preserva cancelamento no histórico", () => {
    const store = createAgendaStore(directory);
    const created = store.schedule(appointment);
    const updated = store.reschedule({ ...appointment, ...created, time: "09:15", workerId: "3" });
    expect(updated.revision).toBe(2);
    expect(() => store.cancel({ ...scope, ...created })).toThrow(expect.objectContaining({ kind: "CONFLICT" }));
    const cancelled = store.cancel({ ...scope, ...updated });
    expect(cancelled.revision).toBe(3);
    expect(store.list(scope, agendaPeriod("2026-12"))).toMatchObject([
      { ...cancelled, time: "09:15", workerId: "3", status: "CANCELLED" },
    ]);
    expect(() => store.schedule({ ...appointment, time: "09:15", workerId: "3" })).not.toThrow();
  });

  it("serializa a decisão de sobreposição entre processos", async () => {
    const code = `
      import { createAgendaStore } from ${JSON.stringify(new URL("./visit-agenda-store.ts", import.meta.url).href)};
      const store = createAgendaStore(process.argv[1]);
      try {
        store.schedule(JSON.parse(process.argv[2]));
        process.stdout.write("scheduled");
      } catch (error) {
        if (error.kind !== "CONFLICT") throw error;
        process.stdout.write("conflict");
      }
    `;
    const execNode = promisify(execFile);
    const args = ["--v8-pool-size=1", "--no-warnings", "--import", "tsx", "--input-type=module",
      "-e", code, directory, JSON.stringify(appointment)];
    const results = await Promise.all([execNode(process.execPath, args), execNode(process.execPath, args)]);
    expect(results.map(result => result.stdout).sort()).toEqual(["conflict", "scheduled"]);
    expect(createAgendaStore(directory).list(scope, agendaPeriod("2026-12"))).toHaveLength(1);
  });
});
