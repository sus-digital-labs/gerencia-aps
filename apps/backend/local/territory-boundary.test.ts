import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boundaryProposalSchema, type BoundaryFeature, type BoundaryProposal } from "@shared/territory-boundary";
import { openPrivateStateDatabase } from "./private-sqlite";
import { createTerritoryStore } from "./territory-boundary-store";
import { polygonCovers, reviewTerritoryBoundary, territoryDigest } from "./territory-boundary-review";

const ibge = "2902906";
const date = "2026-11-25";
const scope = { cnes: "0000001", ine: "0000000002" };
const outer: [number, number][] = [[-41, -15], [-40, -15], [-40, -14], [-41, -14], [-41, -15]];
const hole: [number, number][] = [[-40.7, -14.7], [-40.3, -14.7], [-40.3, -14.3], [-40.7, -14.3], [-40.7, -14.7]];
const area: BoundaryFeature = {
  type: "Feature", properties: { layer: "microarea", ...scope, microarea: "01" },
  geometry: { type: "MultiPolygon", coordinates: [[outer, hole]] },
};
const proposal: BoundaryProposal = {
  ibge, source: "Cenário de testes", validFrom: date, validUntil: null,
  geojson: { type: "FeatureCollection", features: [area] },
};
const review = reviewTerritoryBoundary(undefined, proposal.geojson, [], [scope], date);

describe("Malha territorial", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "aps-boundary-test-")); });
  afterEach(() => rmSync(dir, { recursive: true }));

  it("valida GeoJSON, códigos, anéis, duplicidades e vigência", () => {
    expect(boundaryProposalSchema.safeParse(proposal).success).toBe(true);
    expect(boundaryProposalSchema.safeParse({ ...proposal, validUntil: "2026-11-24" }).success).toBe(false);
    expect(boundaryProposalSchema.safeParse({ ...proposal, geojson: { ...proposal.geojson, features: [area, area] } }).success).toBe(false);
    const invalid = { ...area, geometry: { ...area.geometry, coordinates: [[[]]] } };
    expect(boundaryProposalSchema.safeParse({ ...proposal, geojson: { ...proposal.geojson, features: [invalid] } }).success).toBe(false);
    const nominalProperty = { ...area, properties: { ...area.properties, nomeMorador: "Fixture sintética" } };
    const clean = boundaryProposalSchema.parse({ ...proposal, geojson: { ...proposal.geojson, features: [nominalProperty] } });
    expect(clean.geojson.features[0].properties).not.toHaveProperty("nomeMorador");
  });

  it("inclui bordas, respeita buracos e sinaliza sobreposição e divergência", () => {
    expect(polygonCovers([-41, -14.6], [outer, hole])).toBe(true);
    expect(polygonCovers([-40.7, -14.6], [outer, hole])).toBe(true);
    expect(polygonCovers([-40.5, -14.6], [outer, hole])).toBe(false);
    const overlap = {
      ...area, properties: { layer: "microarea" as const, ...scope, microarea: "02" },
      geometry: { ...area.geometry, coordinates: [[hole]] },
    };
    const homes = [
      { ...scope, lng: -40.6, lat: -14.8, area: "01", recorded: date },
      { ...scope, lng: -40.7, lat: -14.6, area: "01", recorded: date },
      { ...scope, lng: -40.5, lat: -14.6, area: "01", recorded: date },
      { ...scope, lng: -40.1, lat: -14.5, area: null, recorded: date },
      { ...scope, lng: -41.5, lat: -14.5, area: "03", recorded: date },
    ];
    const diff = reviewTerritoryBoundary(proposal.geojson, { ...proposal.geojson, features: [area, overlap] }, homes, [scope], date);
    expect(diff.changes).toEqual([{ action: "added", layer: overlap.properties }]);
    expect(diff.scopes[0]).toMatchObject({ evaluated: 5, agrees: 1, overlapping: 1, conflicting: 1, suggestions: 1, outside: 1, changedCoverage: 2 });
    expect(diff.sourceThrough).toBe(date);
  });

  it("reaproveita propostas, exige aprovação e guarda a versão anterior para reversão", () => {
    const store = createTerritoryStore(dir);
    const add = (candidate: BoundaryProposal, revision: number, watermark = "snapshot") =>
      store.propose(candidate, revision, territoryDigest(candidate), watermark, review, "admin-a");
    const first = add(proposal, 0);
    expect(add(proposal, 0)).toEqual(first);
    const changedSource = add(proposal, 0, "new snapshot");
    expect(changedSource).not.toEqual(first);
    expect(store.active(ibge, date)).toBeNull();
    expect(() => store.publish(ibge, first.id, "admin-a", date)).toThrow(/aprovação/);
    store.approve(ibge, first.id, "Ofício de teste 01", "admin-b");
    expect(store.active(ibge, date)).toBeNull();
    expect(store.publish(ibge, first.id, "admin-b", date)).toEqual({ ...first, revision: 1 });
    expect(() => store.approve(ibge, changedSource.id, "Ofício de teste", "admin-b")).toThrow(/mudou/);

    const second = add({ ...proposal, source: "Segunda versão do teste" }, 1);
    store.approve(ibge, second.id, "Ofício de teste 02", "admin-b");
    store.publish(ibge, second.id, "admin-b", date);
    expect(createTerritoryStore(dir).active(ibge, date)?.id).toBe(second.id);
    expect(store.rollback(ibge, 2, "admin-b", date)).toEqual({ ...first, revision: 3 });
    expect(store.active(ibge, date)?.id).toBe(first.id);
    expect(store.active(ibge, "2026-11-24")).toBeNull();
    expect(store.active("2900000", date)).toBeNull();
  });

  it("persiste os acessos sem nomes e protege a trilha de alterações", () => {
    const store = createTerritoryStore(dir);
    store.recordAccess("admin-a", scope, "pec_nominal_read", 1);
    const file = join(dir, "territorio.sqlite");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const db = openPrivateStateDatabase(file, true)!;
    try {
      expect(db.prepare("SELECT actor,cnes,ine,resource,page FROM territory_access_audit").get())
        .toMatchObject({ actor: "admin-a", ...scope, resource: "pec_nominal_read", page: 1 });
      expect(() => db.exec("DELETE FROM territory_access_audit")).toThrow(/append-only/);
    } finally { db.close(); }
  });
});
