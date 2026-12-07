import { closeSync, constants, fstatSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import type { DatabaseSync } from "node:sqlite";

const nodeRequire = createRequire(import.meta.url);

export function openPrivateStateDatabase(file: string, write: boolean): DatabaseSync | null {
  let fd: number;
  try {
    fd = openSync(file, (write ? constants.O_RDWR | constants.O_CREAT : constants.O_RDONLY)
      | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  } catch (error) {
    if (!write && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o777) !== 0o600) throw new Error("Invalid private database permissions");
    if (!write && stat.size === 0) return null;
  } finally {
    closeSync(fd);
  }
  const { DatabaseSync: SqliteDatabase } = nodeRequire("node:sqlite") as typeof import("node:sqlite");
  return new SqliteDatabase(file, { readOnly: !write });
}
