import { z } from "zod";
import { pecTeamScopeSchema } from "./pec-scope";

export const boundaryUploadBytes = 3 * 1024 * 1024;
export const municipalityCode = z.string().regex(/^[0-9]{7}$/);
const position = z.tuple([z.number().min(-74).max(-28), z.number().min(-35).max(6)]);
const ring = z.array(position).min(4).refine(points => {
  if (points.length < 4) return false;
  const [firstLng, firstLat] = points[0];
  const [lastLng, lastLat] = points[points.length - 1];
  if (firstLng !== lastLng || firstLat !== lastLat) return false;
  let area = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1];
    const [nextX, nextY] = points[i];
    area += (x - firstLng) * (nextY - firstLat) - (nextX - firstLng) * (y - firstLat);
  }
  return Math.abs(area) > 1e-14;
}, "Cada anel precisa ser fechado e delimitar uma área.");

const properties = z.discriminatedUnion("layer", [
  z.object({ layer: z.literal("municipio") }),
  z.object({ layer: z.literal("ubs"), cnes: pecTeamScopeSchema.shape.cnes }),
  pecTeamScopeSchema.extend({ layer: z.literal("microarea"), microarea: z.string().regex(/^[0-9]{2}$/) }),
]);

const feature = z.object({
  type: z.literal("Feature"),
  properties,
  geometry: z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(ring).min(1)).min(1) }),
});

export type BoundaryFeature = z.infer<typeof feature>;
export type BoundaryCollection = { type: "FeatureCollection"; features: BoundaryFeature[] };

export function boundaryFeatureKey({ properties: item }: BoundaryFeature) {
  if (item.layer === "municipio") return item.layer;
  if (item.layer === "ubs") return `ubs/${item.cnes}`;
  return `microarea/${item.cnes}/${item.ine}/${item.microarea}`;
}

const collection = z.object({ type: z.literal("FeatureCollection"), features: z.array(feature).min(1).max(800) })
  .superRefine(({ features }, ctx) => {
    const keys = new Set<string>();
    let positions = 0;
    for (const item of features) {
      keys.add(boundaryFeatureKey(item));
      for (const polygon of item.geometry.coordinates) {
        for (const ring of polygon) positions += ring.length;
      }
    }
    if (keys.size !== features.length) ctx.addIssue({ code: "custom", message: "O GeoJSON repete um identificador de camada." });
    if (positions > 120_000) ctx.addIssue({ code: "custom", message: "O GeoJSON excede 120 mil posições." });
  });

export const boundaryProposalSchema = z.object({
  ibge: municipalityCode,
  source: z.string().trim().min(5).max(240),
  validFrom: z.iso.date(),
  validUntil: z.iso.date().nullable(),
  geojson: collection,
}).refine(item => item.validUntil === null || item.validUntil >= item.validFrom,
  "O fim da vigência precisa ser igual ou posterior ao início.");

export type BoundaryProposal = z.infer<typeof boundaryProposalSchema>;
