import { latLngBounds } from "leaflet";
import { GeoJSON } from "react-leaflet";
import type { BoundaryCollection, BoundaryFeature } from "@shared/territory-boundary";

const colors = { municipio: "#475569", ubs: "#183EFF", microarea: "#44B549" };

export function territoryBoundaryBounds(data: BoundaryCollection) {
  const bounds = latLngBounds([]);
  for (const { geometry } of data.features) {
    for (const [outer] of geometry.coordinates) {
      for (const [lng, lat] of outer) bounds.extend([lat, lng]);
    }
  }
  return bounds;
}

export default function TerritoryBoundaryLayer({ data }: { data: BoundaryCollection }) {
  return (
    <GeoJSON
      data={data}
      style={feature => {
        const item = feature?.properties as BoundaryFeature["properties"] | undefined;
        const color = colors[item?.layer ?? "municipio"];
        return { color, fillColor: color, fillOpacity: 0.08, weight: 2, interactive: false, className: "territory-boundary-polygon" };
      }}
    />
  );
}
