import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { PecTeamScope } from "@shared/pec-scope";
import type { BoundaryProposal } from "@shared/territory-boundary";
import { openPrivateStateDatabase } from "./private-sqlite";
import type { BoundaryReview } from "./territory-boundary-review";

const schema = `
CREATE TABLE IF NOT EXISTS territory_boundary_version (
  id TEXT PRIMARY KEY, ibge TEXT NOT NULL, base_revision INTEGER NOT NULL,
  hash TEXT NOT NULL, source_watermark TEXT NOT NULL, source TEXT NOT NULL,
  valid_from TEXT NOT NULL, valid_until TEXT, author TEXT NOT NULL, created_at TEXT NOT NULL,
  geometry TEXT NOT NULL, review TEXT NOT NULL,
  UNIQUE (ibge,base_revision,hash,source_watermark)
) STRICT;
CREATE TABLE IF NOT EXISTS territory_boundary_publication (
  ibge TEXT PRIMARY KEY, revision INTEGER NOT NULL, active_id TEXT, previous_id TEXT,
  can_rollback INTEGER NOT NULL CHECK (can_rollback IN (0,1)),
  FOREIGN KEY (active_id) REFERENCES territory_boundary_version(id),
  FOREIGN KEY (previous_id) REFERENCES territory_boundary_version(id)
) STRICT;
CREATE TABLE IF NOT EXISTS territory_boundary_event (
  sequence INTEGER PRIMARY KEY, ibge TEXT NOT NULL, version_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('proposed','approved','published','rolled_back')),
  actor TEXT NOT NULL, at TEXT NOT NULL, approval_reference TEXT,
  FOREIGN KEY (version_id) REFERENCES territory_boundary_version(id)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS boundary_approval ON territory_boundary_event(version_id) WHERE action='approved';
CREATE TABLE IF NOT EXISTS territory_access_audit (
  sequence INTEGER PRIMARY KEY, actor TEXT NOT NULL, at TEXT NOT NULL,
  cnes TEXT NOT NULL, ine TEXT NOT NULL, resource TEXT NOT NULL, page INTEGER
) STRICT;
CREATE TRIGGER IF NOT EXISTS boundary_version_no_update BEFORE UPDATE ON territory_boundary_version
  BEGIN SELECT RAISE(ABORT, 'boundary version is immutable'); END;
CREATE TRIGGER IF NOT EXISTS boundary_version_no_delete BEFORE DELETE ON territory_boundary_version
  BEGIN SELECT RAISE(ABORT, 'boundary version is immutable'); END;
CREATE TRIGGER IF NOT EXISTS boundary_event_no_update BEFORE UPDATE ON territory_boundary_event
  BEGIN SELECT RAISE(ABORT, 'boundary audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS boundary_event_no_delete BEFORE DELETE ON territory_boundary_event
  BEGIN SELECT RAISE(ABORT, 'boundary audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS territory_access_no_update BEFORE UPDATE ON territory_access_audit
  BEGIN SELECT RAISE(ABORT, 'territorial access audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS territory_access_no_delete BEFORE DELETE ON territory_access_audit
  BEGIN SELECT RAISE(ABORT, 'territorial access audit is append-only'); END;`;

type Publication = { revision: number; activeId: string | null; previousId: string | null; canRollback: boolean };
type VersionSummary = {
  id: string;
  ibge: string;
  baseRevision: number;
  hash: string;
  source: string;
  validFrom: string;
  validUntil: string | null;
  createdAt: string;
  author: string;
  approvedAt: string | null;
  approvedBy: string | null;
  approvalReference: string | null;
  publishedAt: string | null;
};
type StoredVersion = VersionSummary & { geometry: string; review: string };

const emptyPublication: Publication = { revision: 0, activeId: null, previousId: null, canRollback: false };
const versionSelect = `SELECT v.id,v.ibge,v.base_revision AS baseRevision,v.hash,v.source,v.valid_from AS validFrom,
  v.valid_until AS validUntil,v.author,v.created_at AS createdAt,approved.at AS approvedAt,approved.actor AS approvedBy,
  approved.approval_reference AS approvalReference,
  (SELECT max(ev.at) FROM territory_boundary_event ev WHERE ev.version_id=v.id AND ev.action='published') AS publishedAt`;
const versionJoin = `FROM territory_boundary_version v
  LEFT JOIN territory_boundary_event approved ON approved.version_id=v.id AND approved.action='approved'`;

export class TerritorialStoreError extends Error {
  constructor(public readonly kind: "SERVICE_UNAVAILABLE" | "NOT_FOUND" | "CONFLICT", message: string) {
    super(message);
  }
}

function unavailable() {
  return new TerritorialStoreError("SERVICE_UNAVAILABLE", "O armazenamento local do território está indisponível.");
}

function getPublication(db: DatabaseSync, ibge: string): Publication {
  const row = db.prepare(`SELECT revision,active_id AS activeId,previous_id AS previousId,
    can_rollback AS canRollback FROM territory_boundary_publication WHERE ibge=?`).get(ibge) as
    (Omit<Publication, "canRollback"> & { canRollback: number }) | undefined;
  return row ? { ...row, canRollback: row.canRollback === 1 } : emptyPublication;
}

function getVersion(db: DatabaseSync, ibge: string, id: string) {
  const row = db.prepare(`${versionSelect},v.geometry,v.review ${versionJoin} WHERE v.ibge=? AND v.id=?`).get(ibge, id) as
    StoredVersion | undefined;
  if (!row) throw new TerritorialStoreError("NOT_FOUND", "Versão territorial indisponível neste município.");
  const { geometry, review, ...summary } = row;
  return { ...summary, geojson: JSON.parse(geometry) as BoundaryProposal["geojson"], review: JSON.parse(review) as BoundaryReview };
}

function verifyRevision(publication: Publication, expected: number) {
  if (publication.revision !== expected) {
    throw new TerritorialStoreError("CONFLICT", "A malha publicada mudou. Importe uma proposta sobre a versão atual.");
  }
}

function inForce(version: Pick<VersionSummary, "validFrom" | "validUntil">, date: string) {
  return version.validFrom <= date && (!version.validUntil || date <= version.validUntil);
}

function recordEvent(db: DatabaseSync, ibge: string, id: string, action: string, actor: string, reference?: string) {
  db.prepare(`INSERT INTO territory_boundary_event(ibge,version_id,action,actor,at,approval_reference)
    VALUES(?,?,?,?,?,?)`).run(ibge, id, action, actor, new Date().toISOString(), reference ?? null);
}

export function createTerritoryStore(stateDir = "/run/b360") {
  function access<T>(write: boolean, run: (db: DatabaseSync | null) => T) {
    if (!stateDir) throw unavailable();
    if (stateDir === "/run/b360" && !readFileSync("/proc/self/mountinfo", "utf8")
      .split("\n").some(entry => entry.split(" ")[4] === stateDir)) throw unavailable();
    let db: DatabaseSync | null = null;
    try {
      db = openPrivateStateDatabase(join(stateDir, "territorio.sqlite"), write);
      db?.exec("PRAGMA busy_timeout=1500");
      return run(db);
    } catch (error) {
      if (error instanceof TerritorialStoreError) throw error;
      throw unavailable();
    } finally {
      db?.close();
    }
  }

  function read<T>(empty: T, run: (db: DatabaseSync) => T) {
    return access(false, db => {
      const ready = db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='territory_boundary_version'").get();
      return db && ready ? run(db) : empty;
    });
  }

  function transaction<T>(run: (db: DatabaseSync) => T) {
    return access(true, db => {
      if (!db) throw unavailable();
      db.exec("PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
      try {
        db.exec(schema);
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
    snapshot(ibge: string) {
      return read<{ publication: Publication; version?: ReturnType<typeof getVersion> }>({ publication: emptyPublication }, db => {
        const publication = getPublication(db, ibge);
        const version = publication.activeId ? getVersion(db, ibge, publication.activeId) : undefined;
        return { publication, version };
      });
    },
    list(ibge: string) {
      return read<{ publication: Publication; versions: VersionSummary[] }>({ publication: emptyPublication, versions: [] }, db => {
        const publication = getPublication(db, ibge);
        const versions = db.prepare(`${versionSelect} ${versionJoin} WHERE v.ibge=?
          ORDER BY (v.id IS ?) DESC,v.created_at DESC,v.id LIMIT 60`).all(ibge, publication.activeId) as VersionSummary[];
        return { publication, versions };
      });
    },
    detail(ibge: string, id: string) {
      const version = read<ReturnType<typeof getVersion> | null>(null, db => getVersion(db, ibge, id));
      if (!version) throw new TerritorialStoreError("NOT_FOUND", "Proposta territorial indisponível.");
      return version;
    },
    active(ibge: string, date: string) {
      return read<ReturnType<typeof getVersion> | null>(null, db => {
        const { activeId } = getPublication(db, ibge);
        if (!activeId) return null;
        const version = getVersion(db, ibge, activeId);
        return inForce(version, date) ? version : null;
      });
    },
    propose(input: BoundaryProposal, baseRevision: number, hash: string, watermark: string, review: BoundaryReview, actor: string) {
      return transaction(db => {
        const { ibge, source, validFrom, validUntil, geojson } = input;
        const publication = getPublication(db, ibge);
        verifyRevision(publication, baseRevision);
        const id = randomUUID();
        const inserted = db.prepare(`INSERT INTO territory_boundary_version
          (id,ibge,base_revision,hash,source_watermark,source,valid_from,valid_until,author,created_at,geometry,review)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (ibge,base_revision,hash,source_watermark) DO NOTHING`)
          .run(id, ibge, baseRevision, hash, watermark, source, validFrom, validUntil, actor,
            new Date().toISOString(), JSON.stringify(geojson), JSON.stringify(review));
        if (inserted.changes) {
          recordEvent(db, ibge, id, "proposed", actor);
          return { id };
        }
        return db.prepare(`SELECT id FROM territory_boundary_version WHERE
          ibge=? AND base_revision=? AND hash=? AND source_watermark=?`).get(ibge, baseRevision, hash, watermark) as { id: string };
      });
    },
    approve(ibge: string, id: string, reference: string, actor: string) {
      return transaction(db => {
        const version = getVersion(db, ibge, id);
        verifyRevision(getPublication(db, ibge), version.baseRevision);
        if (version.approvedAt && version.approvalReference !== reference) {
          throw new TerritorialStoreError("CONFLICT", "Esta proposta já tem um registro de aprovação.");
        }
        if (!version.approvedAt) recordEvent(db, ibge, id, "approved", actor, reference);
        return { id };
      });
    },
    publish(ibge: string, id: string, actor: string, date: string) {
      return transaction(db => {
        const publication = getPublication(db, ibge);
        if (publication.activeId === id) return { id, revision: publication.revision };
        const version = getVersion(db, ibge, id);
        verifyRevision(publication, version.baseRevision);
        if (!version.approvedAt || !inForce(version, date)) {
          throw new TerritorialStoreError("CONFLICT", "A publicação exige aprovação registrada e uma versão vigente.");
        }
        const revision = publication.revision + 1;
        db.prepare(`INSERT INTO territory_boundary_publication (ibge,revision,active_id,previous_id,can_rollback) VALUES (?,?,?,?,1)
          ON CONFLICT (ibge) DO UPDATE SET revision=excluded.revision,active_id=excluded.active_id,
          previous_id=excluded.previous_id,can_rollback=1`).run(ibge, revision, id, publication.activeId);
        recordEvent(db, ibge, id, "published", actor);
        return { id, revision };
      });
    },
    rollback(ibge: string, expected: number, actor: string, date: string) {
      return transaction(db => {
        const publication = getPublication(db, ibge);
        verifyRevision(publication, expected);
        if (!publication.canRollback || !publication.activeId) {
          throw new TerritorialStoreError("CONFLICT", "Não há publicação disponível para reverter.");
        }
        if (publication.previousId && !inForce(getVersion(db, ibge, publication.previousId), date)) {
          throw new TerritorialStoreError("CONFLICT", "A versão anterior está fora de vigência.");
        }
        const revision = expected + 1;
        db.prepare(`UPDATE territory_boundary_publication SET revision=?,active_id=?,previous_id=NULL,can_rollback=0 WHERE ibge=?`)
          .run(revision, publication.previousId, ibge);
        recordEvent(db, ibge, publication.activeId, "rolled_back", actor);
        return { id: publication.previousId, revision };
      });
    },
    recordAccess(actor: string, { cnes, ine }: PecTeamScope, resource: string, page?: number) {
      transaction(db => {
        db.prepare(`INSERT INTO territory_access_audit(actor,at,cnes,ine,resource,page) VALUES (?,?,?,?,?,?)`)
          .run(actor, new Date().toISOString(), cnes, ine, resource, page ?? null);
      });
    },
  };
}

const territorialAudit = createTerritoryStore();

export function auditTerritorialAccess(actor: string, scope: PecTeamScope, resource: string, page?: number) {
  try {
    territorialAudit.recordAccess(actor, scope, resource, page);
  } catch (error) {
    if (error instanceof TerritorialStoreError) throw new TRPCError({ code: error.kind, message: error.message });
    throw error;
  }
}
