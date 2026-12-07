import { createHash } from "node:crypto";
import type { PecTeamScope } from "@shared/pec-scope";
import { boundaryFeatureKey, type BoundaryCollection, type BoundaryFeature } from "@shared/territory-boundary";
import type { DomicileForReview, RegistrationCoverage } from "./territory-boundary-source";

type Position = [number, number];
type Polygon = BoundaryFeature["geometry"]["coordinates"][number];
type PreparedArea = { code: string; polygons: Array<{ rings: Polygon; extent: [number, number, number, number] }> };
type ScopeReview = PecTeamScope & {
  evaluated: number;
  agrees: number;
  outside: number;
  conflicting: number;
  overlapping: number;
  suggestions: number;
  changedCoverage: number;
};

export type BoundaryReview = {
  date: string;
  sourceThrough: string | null;
  changes: Array<{ layer: BoundaryFeature["properties"]; action: "added" | "removed" | "changed" }>;
  scopes: ScopeReview[];
  registrations?: RegistrationCoverage[];
};

export function territoryDigest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function ringPosition([lng, lat]: Position, ring: Position[]) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1];
    const [c, d] = ring[i];
    const dx = c - a, dy = d - b;
    const tolerance = 1e-10;
    if (lng >= Math.min(a, c) - tolerance && lng <= Math.max(a, c) + tolerance
      && lat >= Math.min(b, d) - tolerance && lat <= Math.max(b, d) + tolerance
      && Math.abs(dx * (lat - b) - dy * (lng - a)) <= tolerance * Math.hypot(dx, dy)) return "edge";
    if ((b > lat) !== (d > lat) && lng < a + dx * (lat - b) / dy) inside = !inside;
  }
  return inside ? "inside" : "outside";
}

export function polygonCovers(point: Position, [outer, ...holes]: Polygon) {
  const outerPosition = ringPosition(point, outer);
  if (outerPosition === "outside") return false;
  if (outerPosition === "edge") return true;
  return holes.every(hole => ringPosition(point, hole) !== "inside");
}

function extentOf(outer: Position[]): [number, number, number, number] {
  const extent: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of outer) {
    extent[0] = Math.min(extent[0], lng);
    extent[1] = Math.min(extent[1], lat);
    extent[2] = Math.max(extent[2], lng);
    extent[3] = Math.max(extent[3], lat);
  }
  return extent;
}

function preparedAreas(features: BoundaryFeature[]) {
  const scopes = new Map<string, PreparedArea[]>();
  for (const feature of features) {
    const p = feature.properties;
    if (p.layer !== "microarea") continue;
    const scope = `${p.cnes}/${p.ine}`;
    const areas = scopes.get(scope) ?? [];
    areas.push({ code: p.microarea, polygons: feature.geometry.coordinates.map(rings => ({ rings, extent: extentOf(rings[0]) })) });
    scopes.set(scope, areas);
  }
  return scopes;
}

function coveredAreas(areas: PreparedArea[] | undefined, { lng, lat }: DomicileForReview) {
  return (areas ?? []).filter(({ polygons }) => polygons.some(({ extent: [west, south, east, north], rings }) =>
    lng >= west && lng <= east && lat >= south && lat <= north && polygonCovers([lng, lat], rings),
  )).map(area => area.code).sort();
}

export function reviewTerritoryBoundary(
  before: BoundaryCollection | undefined,
  after: BoundaryCollection,
  domiciles: DomicileForReview[],
  scopes: PecTeamScope[],
  date: string,
): BoundaryReview {
  const previous = before?.features ?? [];
  const oldFeatures = new Map(previous.map(item => [boundaryFeatureKey(item), item]));
  const newFeatures = new Map(after.features.map(item => [boundaryFeatureKey(item), item]));
  const changes: BoundaryReview["changes"] = [];
  for (const [key, item] of newFeatures) {
    const old = oldFeatures.get(key);
    if (!old) changes.push({ layer: item.properties, action: "added" });
    else if (territoryDigest(old.geometry) !== territoryDigest(item.geometry)) changes.push({ layer: item.properties, action: "changed" });
  }
  for (const [key, item] of oldFeatures) {
    if (!newFeatures.has(key)) changes.push({ layer: item.properties, action: "removed" });
  }
  const beforeAreas = preparedAreas(previous);
  const afterAreas = preparedAreas(after.features);
  const results = new Map(scopes.map(({ cnes, ine }) => [`${cnes}/${ine}`, {
    cnes, ine, evaluated: 0, agrees: 0, outside: 0, conflicting: 0, overlapping: 0, suggestions: 0, changedCoverage: 0,
  }]));
  let sourceThrough: string | null = null;
  for (const home of domiciles) {
    const key = `${home.cnes}/${home.ine}`;
    const result = results.get(key);
    if (!result) continue;
    const old = coveredAreas(beforeAreas.get(key), home);
    const proposed = coveredAreas(afterAreas.get(key), home);
    if (proposed.length > 1) result.overlapping++;
    else if (!proposed.length) result.outside++;
    else if (home.area === proposed[0]) result.agrees++;
    else if (home.area) result.conflicting++;
    else result.suggestions++;
    if (old.join(",") !== proposed.join(",")) result.changedCoverage++;
    result.evaluated++;
    if (!sourceThrough || home.recorded > sourceThrough) sourceThrough = home.recorded;
  }
  return { date, sourceThrough, changes, scopes: [...results.values()] };
}
