import { closeSync, constants, lstatSync, openSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { queryPEC } from "./pec-db";

/**
 * Tarefas de visita criadas na lista nominal ("Adicionar tarefa"): a enfermeira ou o próprio ACS
 * encaminha a visita ao ACS responsável pela microárea do cidadão. O registro fica no mesmo volume
 * privado do estado das tarefas de ACS (/run/acs-state), em tabela própria.
 */
const directory = "/run/acs-state";
const filename = `${directory}/care-tasks.sqlite`;

export const careTaskScopeSchema = z.strictObject({
  cnes: z.string().regex(/^\d{7}$/),
  ine: z.string().regex(/^\d{10}$/),
});

export const careTaskCreateSchema = careTaskScopeSchema.extend({
  name: z.string().trim().min(3).max(120),
  person: z.string().regex(/^[1-9]\d{0,17}$/).optional(),
  microArea: z.string().trim().max(4).optional(),
  code: z.string().regex(/^[CBM]\d$/),
  practice: z.string().trim().max(24).optional(),
  note: z.string().trim().max(500).optional(),
  createdBy: z.string().trim().max(120).optional(),
});

export const careTaskStatusSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{16}$/),
  cnes: z.string().regex(/^\d{7}$/),
  ine: z.string().regex(/^\d{10}$/),
  status: z.enum(["open", "done", "canceled"]),
});

export type CareTask = {
  id: string;
  cnes: string;
  ine: string;
  person: string | null;
  name: string;
  microArea: string | null;
  code: string;
  practice: string | null;
  assignedName: string | null;
  note: string | null;
  status: "open" | "done" | "canceled";
  createdAt: string;
  createdBy: string | null;
};

type Row = {
  id: string; cnes: string; ine: string; person: string | null; name: string; micro_area: string | null;
  code: string; practice: string | null; assigned_name: string | null; note: string | null;
  status: CareTask["status"]; created_at: string; created_by: string | null;
};

let database: DatabaseSync | undefined;
let unavailable = false;

function openDatabase() {
  if (database || unavailable) return database;
  try {
    const mounted = readFileSync("/proc/self/mountinfo", "utf8").split("\n")
      .some(entry => entry.split(" ")[4] === directory);
    if (!mounted || !lstatSync(directory).isDirectory()) {
      unavailable = true;
      return undefined;
    }
    try {
      closeSync(openSync(filename, constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_RDWR, 0o600));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const file = lstatSync(filename);
    if (!file.isFile() || (file.mode & 0o077) !== 0) {
      unavailable = true;
      return undefined;
    }
    database = new DatabaseSync(filename);
    database.exec(`
      PRAGMA busy_timeout = 1500;
      CREATE TABLE IF NOT EXISTS care_tasks (
        id TEXT PRIMARY KEY NOT NULL,
        cnes TEXT NOT NULL,
        ine TEXT NOT NULL,
        person TEXT,
        name TEXT NOT NULL,
        micro_area TEXT,
        code TEXT NOT NULL,
        practice TEXT,
        assigned_name TEXT,
        note TEXT,
        status TEXT NOT NULL CHECK (status IN ('open','done','canceled')),
        created_at TEXT NOT NULL,
        created_by TEXT
      );
      CREATE INDEX IF NOT EXISTS care_tasks_team ON care_tasks (cnes, ine, status);
    `);
    return database;
  } catch {
    unavailable = true;
    return undefined;
  }
}

/** ACS/TACS responsável pela microárea: quem mais registrou visitas nela na equipe. */
const acsByAreaSql = `
  WITH unit_dim AS (SELECT co_seq_dim_unidade_saude AS id FROM tb_dim_unidade_saude WHERE nu_cnes=$1),
  team_dim AS (SELECT co_seq_dim_equipe AS id FROM tb_dim_equipe WHERE nu_ine=$2),
  actors AS (SELECT co_seq_dim_cbo AS id FROM tb_dim_cbo WHERE nu_cbo IN ('515105','322255'))
  SELECT nullif(btrim(pro.no_profissional),'') AS name, count(*)::int AS visits
  FROM tb_fat_visita_domiciliar f
  JOIN tb_dim_profissional pro ON pro.co_seq_dim_profissional=f.co_dim_profissional AND pro.st_registro_valido=1
  WHERE f.co_dim_unidade_saude IN (SELECT id FROM unit_dim)
    AND f.co_dim_equipe IN (SELECT id FROM team_dim)
    AND f.co_dim_cbo IN (SELECT id FROM actors)
    AND ($3::text IS NULL OR btrim(f.nu_micro_area)=$3)
    AND f.co_dim_tempo >= $4
  GROUP BY 1
  HAVING nullif(btrim(pro.no_profissional),'') IS NOT NULL
  ORDER BY visits DESC, name
  LIMIT 1
`;

const dayKey = (date: Date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return Number(`${year}${month}${day}`);
};

export async function resolveAcsForArea(input: { cnes: string; ine: string; microArea?: string | null }) {
  const area = input.microArea && /^\d{1,2}$/.test(input.microArea) ? input.microArea.padStart(2, "0") : null;
  const since = dayKey(new Date(Date.now() - 365 * 24 * 60 * 60 * 1000));
  try {
    const rows = await queryPEC<{ name: string; visits: number }>(acsByAreaSql, [input.cnes, input.ine, area, since]);
    return rows[0]?.name ?? null;
  } catch {
    return null;
  }
}

function toTask(row: Row): CareTask {
  return {
    id: row.id, cnes: row.cnes, ine: row.ine, person: row.person, name: row.name, microArea: row.micro_area,
    code: row.code, practice: row.practice, assignedName: row.assigned_name, note: row.note,
    status: row.status, createdAt: row.created_at, createdBy: row.created_by,
  };
}

export function listCareTasks(input: z.infer<typeof careTaskScopeSchema>) {
  const db = openDatabase();
  if (!db) return { stateAvailable: false, rows: [] as CareTask[] };
  const rows = db.prepare(
    `SELECT * FROM care_tasks WHERE cnes=? AND ine=? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'done' THEN 1 ELSE 2 END, created_at DESC LIMIT 200`,
  ).all(input.cnes, input.ine) as Row[];
  return { stateAvailable: true, rows: rows.map(toTask) };
}

export async function createCareTask(input: z.infer<typeof careTaskCreateSchema>) {
  const db = openDatabase();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "O armazenamento local de tarefas está indisponível." });
  const assigned = await resolveAcsForArea({ cnes: input.cnes, ine: input.ine, microArea: input.microArea ?? null });
  const id = Array.from({ length: 8 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO care_tasks (id,cnes,ine,person,name,micro_area,code,practice,assigned_name,note,status,created_at,created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,'open',?,?)`,
  ).run(id, input.cnes, input.ine, input.person ?? null, input.name, input.microArea ?? null, input.code,
    input.practice ?? null, assigned, input.note ?? null, createdAt, input.createdBy ?? null);
  const row = db.prepare("SELECT * FROM care_tasks WHERE id=?").get(id) as Row;
  return toTask(row);
}

export function updateCareTaskStatus(input: z.infer<typeof careTaskStatusSchema>) {
  const db = openDatabase();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "O armazenamento local de tarefas está indisponível." });
  const result = db.prepare("UPDATE care_tasks SET status=? WHERE id=? AND cnes=? AND ine=?")
    .run(input.status, input.id, input.cnes, input.ine);
  if (!result.changes) throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada nesta equipe." });
  const row = db.prepare("SELECT * FROM care_tasks WHERE id=?").get(input.id) as Row;
  return toTask(row);
}
