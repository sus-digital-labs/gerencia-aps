import { useState, type FormEvent } from "react";
import { MapPin } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { loadTerritory, TerritoryArea } from "../../../backend/local/modules-territory";
import { formatPecNumber, usePecScope } from "./pec";
import { useAuth } from "@/_core/hooks/useAuth";
import { canOpenScreen } from "@shared/rbac-access";
import { GeographicGrid } from "./geographic-grid";
import {
  areaLabel, ModuleFrame, ModuleNotice, ModulePanel, ModuleQueryState, ModuleScopeFilters, ModuleStats,
  shortDate, useScopedModule,
} from "./modules-ui";

type TerritoryData = Awaited<ReturnType<typeof loadTerritory>>;
type TerritoryView = "territory" | "microareas" | "remapping" | "smart-remapping";

const views = {
  territory: { title: "Mapeamento de Território", path: "/territorio" },
  microareas: { title: "Mapeamento de Microáreas ACS", path: "/territorio/microareas" },
  remapping: { title: "Remapeamento Territorial", path: "/territorio/remapeamento" },
  "smart-remapping": { title: "Remapeamento Inteligente", path: "/territorio/remapeamento-inteligente" },
} satisfies Record<TerritoryView, { title: string; path: string }>;

function AreaTable({ areas }: { areas: TerritoryArea[] }) {
  const [area, setArea] = useState("all");
  const visible = area === "all" ? areas : areas.filter(row => row.area === area);
  return (
    <ModulePanel title="Cadastro por microárea"
      description="Pessoas do cadastro atual e fichas vigentes de domicílios e famílias no PEC. Os ACS/TACS são os que registraram fichas domiciliares da microárea.">
      <label className="flex max-w-xs flex-col gap-1 text-sm font-medium text-slate-700">
        Microárea
        <select className="rounded-md border border-slate-300 bg-white p-2" value={area} onChange={event => setArea(event.target.value)}>
          <option value="all">Todas as microáreas</option>
          {areas.map(row => <option key={row.area} value={row.area}>{areaLabel(row.area)}</option>)}
        </select>
      </label>
      {visible.length ? (
        <Table>
          <TableCaption>Distribuição do cadastro territorial da equipe selecionada</TableCaption>
          <TableHeader><TableRow>
            {["Microárea", "Pessoas", "Domicílios", "Famílias", "Com coordenadas", "ACS/TACS que registraram"].map(label => <TableHead key={label}>{label}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{visible.map(row => (
            <TableRow key={row.area}>
              <TableCell className="font-medium">{areaLabel(row.area)}</TableCell>
              {[row.people, row.dwellings, row.families, row.georeferenced, row.recordingAgents].map((value, index) => (
                <TableCell className="tabular-nums" key={index}>{formatPecNumber.format(value)}</TableCell>
              ))}
            </TableRow>
          ))}</TableBody>
        </Table>
      ) : <p role="status" className="text-sm text-slate-600">Sem cadastro correspondente nesta equipe.</p>}
    </ModulePanel>
  );
}

function Remapping({ areas, smart }: { areas: TerritoryArea[]; smart: boolean }) {
  const eligible = areas.filter(row => /^\d{2}$/.test(row.area));
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [quantity, setQuantity] = useState("");
  const [scenario, setScenario] = useState<{ from: TerritoryArea; to: TerritoryArea; people: number }>();
  const from = eligible.find(row => row.area === origin);
  const to = eligible.find(row => row.area === destination);
  const people = Number(quantity);
  const valid = from && to && origin !== destination && Number.isInteger(people) && people > 0 && people <= from.people;
  const ordered = [...eligible].sort((left, right) => right.people - left.people);
  const most = ordered[0];
  const least = ordered.at(-1);
  const balancingMove = most && least ? Math.floor((most.people - least.people) / 2) : 0;

  function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid) setScenario({ from, to, people });
  }

  function fillScenario() {
    setOrigin(most.area);
    setDestination(least?.area ?? "");
    setQuantity(String(balancingMove));
    setScenario(undefined);
  }

  return (
    <ModulePanel title={smart ? "Balanceamento entre microáreas" : "Simular remanejamento"}
      description="Compare a população de duas microáreas antes e depois de um remanejamento hipotético.">
      {eligible.length < 2 ? <p role="status" className="text-sm text-slate-600">A equipe precisa de duas microáreas numeradas para simular um remanejamento.</p> : (
        <>
          {smart && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
              <p>Maior carga em {areaLabel(most.area)} ({formatPecNumber.format(most.people)} pessoas). Menor carga em {areaLabel(least?.area ?? "sem")} ({formatPecNumber.format(least?.people ?? 0)} pessoas).</p>
              <Button type="button" variant="outline" size="sm" onClick={fillScenario} disabled={balancingMove < 1}>Preencher cenário de equilíbrio</Button>
            </div>
          )}
          <form onSubmit={simulate} className="flex flex-wrap items-end gap-3">
            {[{ label: "Origem", value: origin, update: setOrigin }, { label: "Destino", value: destination, update: setDestination }].map(field => (
              <label key={field.label} className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium text-slate-700">
                {field.label}
                <select className="h-9 rounded-md border border-slate-300 bg-white px-2" value={field.value}
                  onChange={event => { field.update(event.target.value); setScenario(undefined); }}>
                  <option value="">Selecione</option>
                  {eligible.map(row => <option key={row.area} value={row.area}>{areaLabel(row.area)}</option>)}
                </select>
              </label>
            ))}
            <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm font-medium text-slate-700">
              Pessoas a remanejar
              <Input type="number" min="1" max={from?.people} step="1" value={quantity}
                onChange={event => { setQuantity(event.target.value); setScenario(undefined); }} />
            </label>
            <Button type="submit" disabled={!valid}>Simular</Button>
          </form>
          {scenario && (
            <Table>
              <TableCaption>Resultado da simulação para {formatPecNumber.format(scenario.people)} pessoas</TableCaption>
              <TableHeader><TableRow><TableHead>Microárea</TableHead><TableHead className="text-right">Antes</TableHead><TableHead className="text-right">Após a simulação</TableHead></TableRow></TableHeader>
              <TableBody>
                <TableRow><TableCell>{areaLabel(scenario.from.area)}</TableCell><TableCell className="text-right tabular-nums">{formatPecNumber.format(scenario.from.people)}</TableCell><TableCell className="text-right tabular-nums">{formatPecNumber.format(scenario.from.people - scenario.people)}</TableCell></TableRow>
                <TableRow><TableCell>{areaLabel(scenario.to.area)}</TableCell><TableCell className="text-right tabular-nums">{formatPecNumber.format(scenario.to.people)}</TableCell><TableCell className="text-right tabular-nums">{formatPecNumber.format(scenario.to.people + scenario.people)}</TableCell></TableRow>
              </TableBody>
            </Table>
          )}
        </>
      )}
      <ModuleNotice>A publicação de um remapeamento exige polígonos oficiais e aprovação municipal. O cenário calcula apenas a distribuição de pessoas entre as áreas selecionadas.</ModuleNotice>
    </ModulePanel>
  );
}

export function PecTerritoryPage({ view = "territory" }: { view?: TerritoryView }) {
  const scope = usePecScope();
  const { user } = useAuth();
  const query = useScopedModule<TerritoryData>("territory", scope, false);
  const data = query.data;
  const totals = data?.areas.reduce((total, row) => ({
    people: total.people + row.people, households: total.households + row.dwellings,
    families: total.families + row.families, coordinates: total.coordinates + row.georeferenced,
  }), { people: 0, households: 0, families: 0, coordinates: 0 });
  const remapping = view === "remapping" || view === "smart-remapping";
  const key = `${scope.team?.cnes}/${scope.team?.ine}`;
  return (
    <ModuleFrame icon={MapPin} theme={view === "microareas" || view === "smart-remapping" ? view : "territory"} title={views[view].title} description="Cadastro territorial atual da unidade e da equipe">
      <nav className="flex flex-wrap gap-2" aria-label="Páginas do território">
        {Object.entries(views).filter(([, page]) => canOpenScreen(user, page.path)).map(([id, page]) => (
          <Button key={id} asChild size="sm" variant={view === id ? "default" : "outline"}>
            <NavLink end to={`${page.path}?${scope.linkParams}`}>{page.title}</NavLink>
          </Button>
        ))}
      </nav>
      <ModuleScopeFilters scope={scope} current />
      <ModuleQueryState scope={scope} query={query} />
      {data && totals && (
        <>
          <ModuleStats items={[
            { label: "Pessoas vinculadas", value: totals.people },
            { label: "Famílias com domicílio", value: totals.families },
            { label: "Domicílios cadastrados", value: totals.households, detail: data.lastDomicileForm ? `Última ficha em ${shortDate(data.lastDomicileForm)}` : undefined },
            { label: "Domicílios com coordenadas", value: totals.coordinates },
          ]} />
          {view === "territory" && (
            <ModulePanel title="Distribuição geográfica dos domicílios" description="Agrupamentos a partir das coordenadas das fichas vigentes do PEC.">
              <GeographicGrid key={key} cells={data.cells.map(({ dwellings, ...cell }) => ({ ...cell, count: dwellings }))}
                label="domicílios" population="domicílios" />
            </ModulePanel>
          )}
          {remapping && <Remapping key={`${key}/${view}`} areas={data.areas} smart={view === "smart-remapping"} />}
          <AreaTable key={key} areas={data.areas} />
          {view === "microareas" && (
            <ModuleNotice>Limites oficiais, titularidade dos ACS por microárea e edição cartográfica exigem o cadastro territorial homologado pelo município.</ModuleNotice>
          )}
          {canOpenScreen(user, "/vinculo-acompanhamento/cadastro-individual") && <Button asChild variant="outline" size="sm"><Link to={`/vinculo-acompanhamento/cadastro-individual?${scope.linkParams}`}>Consultar cadastro da equipe</Link></Button>}
        </>
      )}
    </ModuleFrame>
  );
}
