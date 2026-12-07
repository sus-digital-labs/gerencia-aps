import "leaflet/dist/leaflet.css";
import { MapContainer } from "react-leaflet";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/_core/hooks/useAuth";
import { canOpenScreen } from "@shared/rbac-access";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/indicators/PageHeader";
import { trpc } from "./trpc";
import { usePecScope } from "./pec";
import TerritoryBoundaryLayer, { territoryBoundaryBounds } from "./territory-boundary-layer";

export function PublishedBoundaryMap() {
  const scope = usePecScope();
  const [, setSearch] = useSearchParams();
  const { user } = useAuth();
  const selected = scope.team;
  const layer = trpc.pecBoundary.layer.useQuery(selected
    ? { cnes: selected.cnes, ine: selected.ine } : { cnes: "", ine: "" },
  { enabled: Boolean(selected), retry: false, refetchOnWindowFocus: false });
  const bounds = layer.data ? territoryBoundaryBounds(layer.data.geojson) : null;

  return <div className="min-h-screen bg-background">
    <PageHeader title="Malha territorial publicada" subtitle="Perímetros homologados e vigentes no município" back={{ to: "/territorio", label: "Voltar ao território" }}
      actions={canOpenScreen(user, "/territorio/malha") && <Button variant="outline" size="sm" asChild><Link to="/territorio/malha">Revisar malha</Link></Button>} />
    <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <label className="grid max-w-xl gap-1.5 text-sm font-medium text-foreground">
        Equipe autorizada
        <select className="h-11 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={selected ? `${selected.cnes}/${selected.ine}` : ""}
          onChange={event => {
            const team = scope.teams.find(item => `${item.cnes}/${item.ine}` === event.target.value);
            if (team) setSearch(previous => { const next = new URLSearchParams(previous); next.set("cnes", team.cnes); next.set("ine", team.ine); return next; });
          }}>
          <option value="">Selecione uma equipe</option>
          {scope.teams.map(team => <option key={`${team.cnes}/${team.ine}`} value={`${team.cnes}/${team.ine}`}>{team.name} · {team.cnes}/{team.ine}</option>)}
        </select>
      </label>
      {scope.directory.isPending && <Card><CardContent className="p-4 text-sm text-muted-foreground" role="status">Consultando equipes autorizadas…</CardContent></Card>}
      {scope.directory.isError && <Card><CardContent className="p-4 text-sm text-destructive" role="alert">Não foi possível consultar as equipes. Tente atualizar a página.</CardContent></Card>}
      {!scope.directory.isPending && !selected && <Card><CardContent className="p-4 text-sm text-muted-foreground">Selecione uma equipe para ver a malha vigente.</CardContent></Card>}
      {selected && layer.isPending && <Card><CardContent className="p-4 text-sm text-muted-foreground" role="status">Consultando a malha publicada…</CardContent></Card>}
      {selected && layer.isError && <Card><CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm text-destructive" role="alert">
        A malha desta equipe ficou indisponível. <Button variant="outline" size="sm" onClick={() => void layer.refetch()}>Tentar novamente</Button>
      </CardContent></Card>}
      {selected && layer.data === null && <Card><CardContent className="p-4 text-sm text-muted-foreground" role="status">Ainda não há uma malha homologada vigente para esta equipe.</CardContent></Card>}
      {selected && layer.data && bounds?.isValid() && <Card className="overflow-hidden">
        <CardContent className="space-y-3 p-4">
          <p className="text-sm text-muted-foreground">Fonte: {layer.data.source}. Vigência desde {layer.data.validFrom.split("-").reverse().join("/")}{layer.data.validUntil ? ` até ${layer.data.validUntil.split("-").reverse().join("/")}` : ""}.</p>
          <div className="isolate overflow-hidden rounded-lg border border-border" role="region" aria-label="Perímetros publicados da equipe">
            <MapContainer key={layer.data.id} bounds={bounds} boundsOptions={{ padding: [20, 20], maxZoom: 15 }} className="h-[min(60vh,40rem)] min-h-72 w-full bg-muted"
              attributionControl={false} scrollWheelZoom={false}>
              <TerritoryBoundaryLayer data={layer.data.geojson} />
            </MapContainer>
          </div>
          <p className="text-xs text-muted-foreground">O PEC permanece a fonte dos vínculos de pessoas e domicílios. Esta camada mostra somente os limites municipais homologados.</p>
        </CardContent>
      </Card>}
    </div>
  </div>;
}
