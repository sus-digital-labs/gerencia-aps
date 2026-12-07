import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { PecTeamScope } from "@shared/pec-scope";
import { openPrivateStateDatabase } from "./private-sqlite";

export const agendaTimeZone = "America/Bahia";

type ScheduledTime = { date: string; time: string; durationMinutes: number };
type VisitStatus = "SCHEDULED" | "CANCELLED";
type VisitReference = PecTeamScope & { id: string; revision: number };

export type VisitEntry = ScheduledTime & {
  id: string;
  revision: number;
  workerId: string;
  recipientId: string;
  status: VisitStatus;
};

type StoredVisit = {
  id: string;
  revision: number;
  worker_id: string;
  recipient_id: string;
  start_minute: number;
  duration_minutes: number;
  status: VisitStatus;
};

export class AgendaStoreError extends Error {
  constructor(public readonly kind: "CONFLICT" | "NOT_FOUND" | "SERVICE_UNAVAILABLE", message: string) {
    super(message);
  }
}

const table = `CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  cnes TEXT NOT NULL,
  ine TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  start_minute INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 15 AND 180),
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED','CANCELLED')),
  revision INTEGER NOT NULL CHECK (revision > 0)
) STRICT;
CREATE INDEX IF NOT EXISTS visits_scope ON visits(cnes,ine,start_minute);
CREATE INDEX IF NOT EXISTS visits_worker ON visits(worker_id,start_minute) WHERE status='SCHEDULED';
CREATE INDEX IF NOT EXISTS visits_recipient ON visits(recipient_id,start_minute) WHERE status='SCHEDULED';`;

// Os minutos representam o relógio civil da agenda. UTC torna a comparação
// de intervalos independente do fuso configurado no processo do servidor.
const minute = (date: string, time = "00:00") => Date.parse(`${date}T${time}:00Z`) / 60_000;

export function agendaPeriod(month: string, date?: string) {
  const start = date ?? `${month}-01`;
  const end = new Date(`${start}T00:00:00Z`);
  if (date) end.setUTCDate(end.getUTCDate() + 1);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  const endDate = end.toISOString().split("T")[0].replace(/^\+0+/, "");
  return { start, end: endDate, fromMinute: minute(start), untilMinute: end.getTime() / 60_000 };
}

function publicEntry(entry: StoredVisit): VisitEntry {
  const dateTime = new Date(entry.start_minute * 60_000).toISOString();
  return {
    id: entry.id, revision: entry.revision, workerId: entry.worker_id, recipientId: entry.recipient_id,
    date: dateTime.slice(0, 10), time: dateTime.slice(11, 16), durationMinutes: entry.duration_minutes, status: entry.status,
  };
}

function unavailable() {
  return new AgendaStoreError("SERVICE_UNAVAILABLE", "O armazenamento privado da agenda está indisponível.");
}

function getVisit(db: DatabaseSync, scope: PecTeamScope & { id: string }) {
  return db.prepare(`SELECT * FROM visits WHERE id = ? AND cnes = ? AND ine = ?`)
    .get(scope.id, scope.cnes, scope.ine) as StoredVisit | undefined;
}

function requireCurrentVisit(db: DatabaseSync, input: VisitReference) {
  const entry = getVisit(db, input);
  if (!entry) throw new AgendaStoreError("NOT_FOUND", "Visita local indisponível nesta equipe.");
  if (entry.revision !== input.revision || entry.status !== "SCHEDULED") {
    throw new AgendaStoreError("CONFLICT", "A visita mudou. Atualize a agenda antes de continuar.");
  }
  return entry;
}

function assertAvailable(db: DatabaseSync, input: ScheduledTime & { workerId: string; recipientId: string }, excludeId = "") {
  const start = minute(input.date, input.time);
  const conflict = db.prepare(`
    SELECT 1 FROM visits WHERE status='SCHEDULED' AND id<>?
      AND (worker_id=? OR recipient_id=?)
      AND start_minute<? AND start_minute+duration_minutes>? LIMIT 1`)
    .get(excludeId, input.workerId, input.recipientId, start + input.durationMinutes, start);
  if (conflict) {
    throw new AgendaStoreError("CONFLICT", "O profissional ou o morador já tem uma visita local nesse intervalo.");
  }
  return start;
}

export function createAgendaStore(stateDir = "/run/acs-state") {
  function access<T>(write: boolean, run: (db: DatabaseSync | null) => T) {
    if (!stateDir) throw unavailable();
    if (stateDir === "/run/acs-state" && !readFileSync("/proc/self/mountinfo", "utf8")
      .split("\n").some(entry => entry.split(" ")[4] === stateDir)) throw unavailable();
    let db: DatabaseSync | null = null;
    try {
      db = openPrivateStateDatabase(join(stateDir, "agenda-visitas.sqlite"), write);
      db?.exec("PRAGMA busy_timeout=1000");
      return run(db);
    } catch (error) {
      if (error instanceof AgendaStoreError) throw error;
      throw unavailable();
    } finally {
      db?.close();
    }
  }

  function read<T>(empty: T, run: (db: DatabaseSync) => T) {
    return access(false, db => {
      const initialized = db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='visits'").get();
      return db && initialized ? run(db) : empty;
    });
  }

  function transaction<T>(run: (db: DatabaseSync) => T) {
    return access(true, db => {
      if (!db) throw unavailable();
      db.exec("PRAGMA synchronous=FULL");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.exec(table);
        const result = run(db);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    });
  }

  return {
    list(scope: PecTeamScope, range: { fromMinute: number; untilMinute: number }): VisitEntry[] {
      return read([], db => (db.prepare(`
        SELECT * FROM visits WHERE cnes=? AND ine=? AND start_minute>=? AND start_minute<?
        ORDER BY start_minute,id`)
        .all(scope.cnes, scope.ine, range.fromMinute, range.untilMinute) as StoredVisit[]).map(publicEntry));
    },
    getCurrent(input: VisitReference): VisitEntry {
      const entry = read<VisitEntry | null>(null, db => publicEntry(requireCurrentVisit(db, input)));
      if (!entry) throw new AgendaStoreError("NOT_FOUND", "Visita local indisponível nesta equipe.");
      return entry;
    },
    schedule(input: PecTeamScope & ScheduledTime & { workerId: string; recipientId: string }) {
      return transaction(db => {
        const start = assertAvailable(db, input);
        const id = randomUUID();
        const revision = 1;
        db.prepare(`INSERT INTO visits
          (id,cnes,ine,worker_id,recipient_id,start_minute,duration_minutes,status,revision)
          VALUES (?,?,?,?,?,?,?,'SCHEDULED',?)`)
          .run(id, input.cnes, input.ine, input.workerId, input.recipientId, start, input.durationMinutes, revision);
        return { id, revision };
      });
    },
    reschedule(input: VisitReference & ScheduledTime & { workerId: string }) {
      return transaction(db => {
        const entry = requireCurrentVisit(db, input);
        const start = assertAvailable(db, { ...input, recipientId: entry.recipient_id }, input.id);
        const revision = entry.revision + 1;
        db.prepare(`UPDATE visits SET worker_id=?,start_minute=?,duration_minutes=?,revision=? WHERE id=?`)
          .run(input.workerId, start, input.durationMinutes, revision, input.id);
        return { id: input.id, revision };
      });
    },
    cancel(input: VisitReference) {
      return transaction(db => {
        const entry = requireCurrentVisit(db, input);
        const revision = entry.revision + 1;
        db.prepare(`UPDATE visits SET status='CANCELLED',revision=? WHERE id=?`).run(revision, input.id);
        return { id: input.id, revision };
      });
    },
  };
}
