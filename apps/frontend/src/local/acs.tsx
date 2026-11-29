import { useId, useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { BarChart2, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Clock3, Download, FileText, History, Home, MapPin, Minus, Plus, Search, Table2, Target, Trash2, TrendingDown, TrendingUp, Trophy, Users } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { shiftApsCompetence } from "@shared/aps-competence";
import { csvCell } from "@shared/local-csv";
import { hasPermission } from "@/lib/access";
import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  loadAcsDirectory, loadAcsMap, loadAcsOverview, loadAcsRanking, loadAcsTimeline,
} from "../../../backend/local/acs-visits";
import type { loadAcsTasks } from "../../../backend/local/acs-tasks";
import type { AcsGoalMetric, loadAcsGoals } from "../../../backend/local/acs-goals";
import { VisitRows, VisitsWorkspace } from "./acs-visits";
import { AcsActiveSearchWorkspace } from "./acs-active-search";
import { GeographicGrid } from "./geographic-grid";
import { formatPecNumber, pecJson } from "./pec";
import { SectionSkeleton } from "@/components/loading/skeletons";
import {
  CompetenceSelect, ErrorBlock, formatCompetence, ModuleHeader, MoreFilters, pinnedCell, ScrollHint, StatusPill, statGrid, touchTarget,
} from "./modules-ui";

type Directory = Awaited<ReturnType<typeof loadAcsDirectory>>;
type Overview = Awaited<ReturnType<typeof loadAcsOverview>>;
type Ranking = Awaited<ReturnType<typeof loadAcsRanking>>;
type Timeline = Awaited<ReturnType<typeof loadAcsTimeline>>;
type Tasks = Awaited<ReturnType<typeof loadAcsTasks>>;
type VisitMap = Awaited<ReturnType<typeof loadAcsMap>>;
type GoalsResponse = Awaited<ReturnType<typeof loadAcsGoals>>;

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const lines = [
    headers.map(csvCell).join(";"),
    ...rows.map(row => row.map(csvCell).join(";")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const goalMetricLabels: Record<AcsGoalMetric, string> = {
  completed: "Visitas realizadas",
  recorded: "Visitas registradas",
  completion_rate: "Taxa de realização (%)",
};

function completionRate(completed: number, recorded: number) {
  if (!recorded) return "0%";
  return `${formatPecNumber.format(Math.round((1000 * completed) / recorded) / 10)}%`;
}

const acsTabs = [
  { id: "visitas", label: "Visitas", icon: Table2 },
  { id: "busca-ativa", label: "Busca ativa", icon: Search },
  { id: "mapa", label: "Mapa", icon: MapPin },
  { id: "producao", label: "Produção", icon: BarChart2 },
  { id: "acs", label: "ACS com visitas", icon: Users },
  { id: "tarefas", label: "Tarefas", icon: ClipboardList },
  { id: "desempenho", label: "Desempenho", icon: Target },
  { id: "historico", label: "Histórico", icon: History },
  { id: "comparativo", label: "Comparativo", icon: BarChart2 },
  { id: "auditoria", label: "Auditoria", icon: FileText },
  { id: "metas", label: "Metas", icon: Target },
] as const;
type AcsTab = typeof acsTabs[number]["id"];

// Cada rota é um subitem do menu lateral (Gestão ACS); o menu ativo e o título dizem onde a pessoa está.
const pages = [
  { path: "/acs", title: "Gestão de ACS", icon: Users },
  { path: "/acs/ranking", title: "Ranking dos ACS", icon: Trophy },
  { path: "/acs/timeline", title: "Histórico de visitas", icon: CalendarDays },
  { path: "/acs/tarefas", title: "Tarefas Pendentes", icon: ClipboardList },
] as const;
const cboLabels = { "515105": "ACS", "322255": "TACS" } as const;
const outcomes = { "1": "Realizada", "2": "Recusada", "3": "Ausente", unknown: "Não informado" } as const;
const number = (value: number) => formatPecNumber.format(value);
const formatDay = (value: string) => value.split("-").reverse().join("/");
const formatCbo = (value: string) => cboLabels[value as keyof typeof cboLabels] ?? value;
const formatArea = (value: string) => value === "FA" ? "Fora de área" : value === "unknown" ? "Não identificada" : value;
const formatOutcome = (value: string) => outcomes[value as keyof typeof outcomes] ?? outcomes.unknown;

function useAcsData<T>(resource: string, params?: URLSearchParams, enabled = true) {
  return useQuery({
    queryKey: ["pec-acs", resource, params?.toString()], enabled,
    queryFn: ({ signal }) => pecJson<T>(`acs/${resource}`, params, signal),
    retry: false, refetchOnWindowFocus: false, gcTime: 0, placeholderData: keepPreviousData,
    staleTime: resource === "directory" || resource === "overview" ? 60_000 : 0,
  });
}

function Data<T>({ query, children, title = "Não foi possível consultar o PEC local", scope }: {
  query: UseQueryResult<T, Error>; children: (value: T) => ReactNode; title?: string; scope?: string;
}) {
  if (query.isError) return (
    <ErrorBlock title={title} error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()}
      scope={scope} updatedAt={query.dataUpdatedAt} />
  );
  if (!query.data) return <SectionSkeleton lines={6} label="Consultando o PEC local…" />;
  return children(query.data);
}


function Field({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
      {label}
      <select value={value} onChange={event => onChange(event.target.value)}
        className="h-9 max-w-full rounded-md border border-input bg-background px-3 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {children}
      </select>
    </label>
  );
}

function Metrics({ items }: { items: Array<[string, number | null]> }) {
  return (
    <dl className={statGrid(items.length)}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-xl border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums">
            {value === null ? <><span aria-hidden="true">—</span><span className="sr-only">Indisponível</span></> : number(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-muted-foreground" role="status">{children}</p>;
}

function Pagination({ page, hasNextPage, setPage }: { page: number; hasNextPage: boolean; setPage: (page: number) => void }) {
  return (
    <nav aria-label="Paginação" className="mt-4 flex flex-wrap items-center justify-end gap-3 text-sm">
      <Button size="sm" variant="outline" className={touchTarget} disabled={page === 1} onClick={() => setPage(page - 1)}>
        <ChevronLeft aria-hidden="true" /> Anterior
      </Button>
      <span className="tabular-nums">Página {page}</span>
      <Button size="sm" variant="outline" className={touchTarget} disabled={!hasNextPage} onClick={() => setPage(page + 1)}>
        Próxima <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
}

function OverviewContent({ data, scopeSearch }: { data: Overview; scopeSearch: URLSearchParams }) {
  const { totals, assignmentCount, period } = data;
  const observed = period.coverage !== "outside";
  const timeline = (name: string, value: string) => ({ pathname: "/acs/timeline", search: `?${new URLSearchParams([
    ...scopeSearch.entries(), [name, value],
  ])}` });
  return (
    <>
      <Metrics items={[
        ["Visitas registradas", observed ? totals.recorded : null],
        ["Visitas realizadas", observed ? totals.completed : null],
        ["Ausências e recusas", observed ? totals.absent + totals.refused : null],
        ["Profissionais com lotação auditada", assignmentCount],
      ]} />
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold leading-snug">Profissionais ACS e TACS</h2>
          <CardDescription>
            Lotação conforme a última situação auditada no PEC até {formatDay(period.asOf)}. A produção considera as visitas no recorte.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.unnamedVisits > 0 && <p className="mb-3 text-sm text-muted-foreground">
            {number(data.unnamedVisits)} visita(s) sem autoria identificada no PEC aparecem nos totais da equipe.
          </p>}
          {data.professionals.length ? (
            <div className="space-y-2"><ScrollHint /><Table aria-label="Profissionais ACS e TACS" className="min-w-[560px] md:min-w-0">
              <TableHeader><TableRow>
                <TableHead className={pinnedCell}>Profissional</TableHead><TableHead>Ocupação</TableHead><TableHead>Lotação auditada</TableHead>
                <TableHead className="text-right">Registradas</TableHead><TableHead className="text-right">Realizadas</TableHead>
              </TableRow></TableHeader>
              <TableBody>{data.professionals.map((row, index) => (
                <TableRow key={row.id ?? `assignment-${index}`}>
                  <TableCell className={`${pinnedCell} min-w-[9rem] whitespace-normal font-medium`}>{row.id ? (
                    <Link className="text-primary underline underline-offset-4 hover:text-primary/80" to={timeline("profissional", row.id)}>{row.name ?? "Nome indisponível"}</Link>
                  ) : row.name ?? "Nome indisponível"}</TableCell>
                  <TableCell>{row.cbos.map(formatCbo).join(" / ")}</TableCell>
                  <TableCell>{row.assigned ? "Ativa no recorte" : "Sem evidência ativa"}</TableCell>
                  <TableCell className="text-right tabular-nums">{observed ? number(row.recorded) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{observed ? number(row.completed) : "—"}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table></div>
          ) : <Empty>Nenhum profissional ACS/TACS identificado neste recorte.</Empty>}
        </CardContent>
      </Card>
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="flex items-center gap-2 text-lg font-semibold leading-snug"><Home className="size-4" aria-hidden="true" /> Visitas por microárea</h2>
          <CardDescription>Microárea registrada na ficha de visita.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.areas.length ? (
            <div className="space-y-2"><ScrollHint /><Table aria-label="Visitas por microárea" className="min-w-[560px] md:min-w-0">
              <TableHeader><TableRow>
                <TableHead className={pinnedCell}>Microárea</TableHead><TableHead className="text-right">Registradas</TableHead>
                <TableHead className="text-right">Realizadas</TableHead><TableHead className="text-right">Ausências</TableHead>
                <TableHead className="text-right">Recusas</TableHead><TableHead className="text-right">Sem desfecho</TableHead>
              </TableRow></TableHeader>
              <TableBody>{data.areas.map(row => (
                <TableRow key={row.area}>
                  <TableCell className={pinnedCell}><Link className="text-primary underline underline-offset-4 hover:text-primary/80" to={timeline("microarea", row.area)}>{formatArea(row.area)}</Link></TableCell>
                  {[row.recorded, row.completed, row.absent, row.refused, row.unknown].map((value, index) => (
                    <TableCell key={index} className="text-right tabular-nums">{number(value)}</TableCell>
                  ))}
                </TableRow>
              ))}</TableBody>
            </Table></div>
          ) : <Empty>Nenhuma visita com microárea no recorte consultado.</Empty>}
        </CardContent>
      </Card>
    </>
  );
}

function AcsRanking({ params, title = "Visitas realizadas por profissional" }: { params: URLSearchParams; title?: string }) {
  const { user } = useAuth();
  const canExport = hasPermission(user, "feature:reports-export");
  const csvScopeId = useId();
  const query = useAcsData<Ranking>("ranking", params);
  return <Data query={query} title="Não foi possível carregar a produção por ACS">{data => (
    <Card className="shadow-none">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold leading-snug">{title}</h2>
          <CardDescription>Ordem pelo total de visitas realizadas no PEC. Totais iguais compartilham a posição.</CardDescription>
        </div>
        {canExport && data.rows.length > 0 && (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button type="button" variant="outline" size="sm" className={touchTarget} aria-describedby={csvScopeId}
              onClick={() => downloadCsv(
                `producao-acs-${params.get("month") ?? "competencia"}.csv`,
                ["Posição", "Profissional", "Ocupação", "Realizadas", "Registradas", "Realização (%)", "Ausências", "Recusas", "Microáreas"],
                data.rows.map(row => [`${row.rank}º`, row.name ?? "Nome indisponível", row.cbos.map(formatCbo).join(" / "),
                  row.completed, row.recorded, completionRate(row.completed, row.recorded), row.absent, row.refused, row.areaCount]),
              )}>
              <Download className="size-4" aria-hidden="true" /> Exportar CSV
            </Button>
            <span id={csvScopeId} className="text-xs text-muted-foreground">Exporta todas as linhas do ranking exibido.</span>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {data.unattributedVisits > 0 && <p className="mb-3 text-sm text-muted-foreground">
          {number(data.unattributedVisits)} visita(s) do recorte têm autoria indisponível.
        </p>}
        {data.rows.length ? (
          <div className="space-y-2">
            <ScrollHint />
            {/* Posição e profissional ficam presos no celular; a realização vem logo depois. */}
            <Table aria-label="Ranking ACS/TACS" className="min-w-[640px] md:min-w-0">
              <TableHeader><TableRow>
                <TableHead className={pinnedCell}>Posição · Profissional</TableHead>
                <TableHead className="text-right">Realização</TableHead>
                <TableHead className="text-right">Realizadas</TableHead><TableHead className="text-right">Registradas</TableHead>
                <TableHead className="text-right">Ausências</TableHead><TableHead className="text-right">Recusas</TableHead>
                <TableHead className="text-right">Microáreas</TableHead><TableHead>Ocupação</TableHead>
              </TableRow></TableHeader>
              <TableBody>{data.rows.map(row => (
                <TableRow key={row.id}>
                  <TableCell className={`${pinnedCell} min-w-[9rem] max-w-[12rem] whitespace-normal font-medium md:max-w-none`}>
                    <span className="tabular-nums text-muted-foreground">{row.rank}º</span> {row.name ?? "Nome indisponível"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{completionRate(row.completed, row.recorded)}</TableCell>
                  {[row.completed, row.recorded, row.absent, row.refused, row.areaCount].map((value, index) => (
                    <TableCell key={index} className="text-right tabular-nums">{number(value)}</TableCell>
                  ))}
                  <TableCell>{row.cbos.map(formatCbo).join(" / ")}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        ) : <Empty>Nenhuma visita com autoria identificada neste recorte.</Empty>}
      </CardContent>
    </Card>
  )}</Data>;
}

function AcsTimeline({ params, setPage }: { params: URLSearchParams; setPage: (page: number) => void }) {
  const query = useAcsData<Timeline>("timeline", params);
  return <Data query={query} title="Não foi possível carregar as visitas dos ACS">{data => <VisitRows data={data} today={new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date())} onPage={setPage} />}</Data>;
}

async function changeTask(input: { token: string; status: "open" | "completed" }) {
  const response = await fetch("/api/local/acs/tasks/status", {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  if (response.status === 401) {
    window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    throw new Error("Sua sessão expirou.");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message ?? "A situação da tarefa não pôde ser atualizada.");
  }
}

function AcsTasks({ params, setPage }: { params: URLSearchParams; setPage: (page: number) => void }) {
  const query = useAcsData<Tasks>("tasks", params);
  const client = useQueryClient();
  // O servidor só aceita a mudança de situação da tarefa vinda do superadmin.
  const { user } = useAuth();
  const canChangeTask = user?.role === "admin";
  const canExport = hasPermission(user, "feature:reports-export");
  const csvScopeId = useId();
  const [filterText, setFilterText] = useState("");
  const change = useMutation({
    mutationFn: changeTask,
    onSuccess: async (_value, input) => {
      toast.success(input.status === "completed" ? "Tarefa concluída neste painel." : "Tarefa reaberta neste painel.");
      await client.invalidateQueries({ queryKey: ["pec-acs", "tasks"] });
    },
  });
  return <Data query={query} title="Não foi possível carregar as tarefas de revisão">{data => {
    const term = filterText.trim().toLocaleLowerCase("pt-BR");
    const visibleRows = term
      ? data.rows.filter(item =>
          item.name.toLocaleLowerCase("pt-BR").includes(term)
          || (item.professional?.toLocaleLowerCase("pt-BR").includes(term) ?? false))
      : data.rows;
    return (
      <>
        <Metrics items={[
          ["Revisões identificadas no PEC", data.period.coverage === "outside" ? null : data.counts.candidates],
          ["Pendentes no aplicativo", data.period.coverage === "outside" ? null : data.counts.open],
          ["Concluídas no aplicativo", data.period.coverage === "outside" ? null : data.counts.completed],
        ]} />
        <Card className="shadow-none">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold leading-snug">Revisões por ausência ou recusa</h2>
              <CardDescription>
                Última tentativa no mês para cidadãos atualmente vinculados à equipe, sem visita realizada pela equipe no mesmo dia ou depois, segundo a cópia local.
                A situação operacional fica registrada no Saúde Brasil 360, não no PEC.
              </CardDescription>
            </div>
            {canExport && visibleRows.length > 0 && (
              <div className="flex flex-col items-start gap-1 sm:items-end">
                <Button type="button" variant="outline" size="sm" className={touchTarget} aria-describedby={csvScopeId}
                  onClick={() => downloadCsv(
                    `tarefas-acs-${params.get("month") ?? "competencia"}.csv`,
                    ["Cidadão", "Tentativa", "Desfecho no PEC", "Profissional da visita", "Microárea", "Situação operacional"],
                    visibleRows.map(item => [item.name, formatDay(item.day), formatOutcome(item.outcome),
                      item.professional ?? "Não identificado", formatArea(item.area),
                      item.status === "completed" ? "Concluída" : item.status === "open" ? "Pendente" : "Indisponível"]),
                  )}>
                  <Download className="size-4" aria-hidden="true" /> Exportar CSV
                </Button>
                <span id={csvScopeId} className="text-xs text-muted-foreground">Exporta apenas as tarefas filtradas nesta página.</span>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-w-sm space-y-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Filtrar tarefas"
                  aria-describedby="acs-tasks-filter-hint"
                  placeholder="Cidadão ou profissional"
                  value={filterText}
                  onChange={event => setFilterText(event.target.value)}
                  className="pl-9"
                />
              </div>
              <p id="acs-tasks-filter-hint" className="text-xs text-muted-foreground">Filtra apenas as tarefas desta página.</p>
            </div>
            {!data.stateAvailable && <p className="text-sm" role="status">O armazenamento da situação operacional está indisponível.</p>}
            {change.isError && <ErrorBlock title="Não foi possível mudar a situação da tarefa" error={change.error}>
              <Button size="sm" variant="outline" className={touchTarget} onClick={() => { change.reset(); void query.refetch(); }}>
                Atualizar tarefas
              </Button>
            </ErrorBlock>}
            {visibleRows.length ? (
              <div className="space-y-2">
                <ScrollHint />
                {/* Cidadão preso no celular; a situação e a ação vêm logo depois, antes dos dados de apoio. */}
                <Table aria-label="Tarefas de acompanhamento" className="min-w-[720px] md:min-w-0">
                  <TableHeader><TableRow>
                    <TableHead className={pinnedCell}>Cidadão</TableHead>
                    <TableHead>Situação operacional</TableHead>{canChangeTask && <TableHead>Ação</TableHead>}
                    <TableHead>Desfecho no PEC</TableHead><TableHead>Tentativa</TableHead>
                    <TableHead>Profissional da visita</TableHead><TableHead>Microárea</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>{visibleRows.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell className={`${pinnedCell} min-w-[9rem] max-w-[12rem] whitespace-normal font-medium md:max-w-none`}>{item.name}</TableCell>
                      <TableCell>
                        <StatusPill tone={item.status === "completed" ? "ok" : item.status === "open" ? "warn" : "neutral"}>
                          {item.status === "completed" ? "Concluída" : item.status === "open" ? "Pendente" : "Indisponível"}
                        </StatusPill>
                        {item.updatedAt && <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">
                          {new Date(item.updatedAt).toLocaleString("pt-BR", {
                            timeZone: "America/Bahia", dateStyle: "short", timeStyle: "short",
                          })}
                        </span>}
                      </TableCell>
                      {canChangeTask && <TableCell>{item.token && item.status && (
                        <Button size="sm" variant="outline" className={touchTarget} disabled={change.isPending}
                          onClick={() => change.mutate({ token: item.token!, status: item.status === "completed" ? "open" : "completed" })}>
                          {item.status === "completed" ? "Reabrir" : "Concluir"}
                        </Button>
                      )}</TableCell>}
                      <TableCell>
                        <StatusPill tone={item.outcome === "2" ? "danger" : item.outcome === "3" ? "warn" : "neutral"}>
                          {formatOutcome(item.outcome)}
                        </StatusPill>
                      </TableCell>
                      <TableCell className="tabular-nums"><time dateTime={item.day}>{formatDay(item.day)}</time></TableCell>
                      <TableCell>{item.professional ?? "Não identificado"}</TableCell>
                      <TableCell>{formatArea(item.area)}</TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              </div>
            ) : data.stateAvailable || params.get("status") !== "completed"
              ? <Empty>Nenhuma tarefa encontrada com estes filtros.</Empty>
              : <Empty>A consulta de tarefas concluídas depende do armazenamento local.</Empty>}
            <Pagination {...data} setPage={setPage} />
          </CardContent>
        </Card>
      </>
    );
  }}</Data>;
}

function AcsVisitMap({ params }: { params: URLSearchParams }) {
  const query = useAcsData<VisitMap>("map", params);
  return <Card className="shadow-none">
    <CardHeader><h2 className="text-lg font-semibold leading-snug">Mapa de Visitas</h2><CardDescription>Visitas georreferenciadas no recorte do PEC.</CardDescription></CardHeader>
    <CardContent><Data query={query} title="Não foi possível carregar o mapa de visitas">{data => <GeographicGrid cells={data.cells} label="visitas" population="pessoas distintas" />}</Data></CardContent>
  </Card>;
}

function AcsWithVisits({ data, scope }: { data: Overview; scope: URLSearchParams }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const workers = data.professionals.filter(worker => worker.recorded > 0 &&
    (!term || worker.name?.toLocaleLowerCase("pt-BR").includes(term)));
  return <>
    <div className="relative max-w-64"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input aria-label="Buscar ACS" placeholder="Buscar ACS…" value={search} onChange={event => setSearch(event.target.value)} className="pl-10" />
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {workers.map((worker, index) => <Card key={worker.id ?? index} className="shadow-none">
        <CardHeader><h2 className="text-base font-semibold leading-snug">{worker.name ?? "Nome indisponível"}</h2>
          <CardDescription>{worker.cbos.map(formatCbo).join(" / ")}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm tabular-nums">{number(worker.recorded)} registradas · {number(worker.completed)} realizadas</p>
          {worker.id && <Button size="sm" variant="outline" className={touchTarget} asChild>
            <Link to={`/acs?${new URLSearchParams([...scope, ["aba", "desempenho"], ["profissional", worker.id]])}`}>Ver desempenho</Link>
          </Button>}
        </CardContent>
      </Card>)}
    </div>
    {!workers.length && <Empty>Nenhum profissional com visitas encontrado neste recorte.</Empty>}
  </>;
}

function AcsComparison({ current, scope, month, minMonth }: { current: Overview; scope: URLSearchParams; month: string; minMonth: string }) {
  const previousMonth = shiftApsCompetence(month, -1);
  const previous = new URLSearchParams(scope);
  previous.set("month", previousMonth);
  const query = useAcsData<Overview>("overview", previous, previousMonth >= minMonth);
  return <Card className="shadow-none">
    <CardHeader><h2 className="text-lg font-semibold leading-snug">Comparativo de visitas</h2><CardDescription>Mesma unidade e equipe em duas competências.</CardDescription></CardHeader>
    <CardContent className="space-y-4">{previousMonth < minMonth ? <Empty>Primeira competência disponível. O mês anterior está fora do recorte.</Empty> :
      <Data query={query} title="Não foi possível carregar a competência anterior">{data => {
        const diff = current.totals.completed - data.totals.completed;
        const pct = data.totals.completed > 0 ? Math.round((1000 * diff) / data.totals.completed) / 10 : null;
        return (
          <>
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <span>Variação de realizadas ({formatCompetence(previousMonth)} → {formatCompetence(month)}):</span>
              <StatusPill tone={diff > 0 ? "ok" : diff < 0 ? "danger" : "neutral"} icon={diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus}>
                {diff > 0 ? `+${number(diff)}` : number(diff)} visitas{pct !== null ? ` (${pct > 0 ? `+${formatPecNumber.format(pct)}` : formatPecNumber.format(pct)}%)` : ""}
              </StatusPill>
            </div>
            <ScrollHint />
            <Table className="min-w-[560px] md:min-w-0">
              <TableHeader><TableRow>
                <TableHead>Competência</TableHead><TableHead>Cobertura</TableHead>
                <TableHead className="text-right">Registradas</TableHead><TableHead className="text-right">Realizadas</TableHead>
                <TableHead className="text-right">Realização</TableHead>
                <TableHead className="text-right">Ausências</TableHead><TableHead className="text-right">Recusas</TableHead>
              </TableRow></TableHeader>
              <TableBody>{([[previousMonth, data], [month, current]] as const).map(([key, { period, totals }]) => {
                const off = period.coverage === "outside";
                return <TableRow key={key}>
                  <TableCell className="font-medium tabular-nums">{formatCompetence(key)}</TableCell>
                  <TableCell>{off ? "Sem cobertura" : period.coverage === "partial" ? "Parcial" : "Observada"}</TableCell>
                  <TableCell className="text-right tabular-nums">{off ? "—" : number(totals.recorded)}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{off ? "—" : number(totals.completed)}</TableCell>
                  <TableCell className="text-right tabular-nums">{off ? "—" : completionRate(totals.completed, totals.recorded)}</TableCell>
                  <TableCell className="text-right tabular-nums">{off ? "—" : number(totals.absent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{off ? "—" : number(totals.refused)}</TableCell>
                </TableRow>;
              })}</TableBody>
            </Table>
          </>
        );
      }}</Data>}</CardContent>
  </Card>;
}

function AcsGoals({ cnes, ine, month, data, areas, agents }: {
  cnes: string;
  ine: string;
  month: string;
  data: Overview;
  areas: string[];
  agents: Overview["professionals"];
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const client = useQueryClient();
  const scopeParams = new URLSearchParams({ cnes, ine, month });
  const goalsQuery = useAcsData<GoalsResponse>("goals", scopeParams);
  const [title, setTitle] = useState("");
  const [metric, setMetric] = useState<AcsGoalMetric>("completed");
  const [target, setTarget] = useState("100");
  const [scopeChoice, setScopeChoice] = useState("team");
  const [notes, setNotes] = useState("");

  const createGoal = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const response = await fetch("/api/local/acs/goals", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 401) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        throw new Error("Sua sessão expirou.");
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? "Não foi possível salvar a meta.");
      }
      return response.json();
    },
    onSuccess: async () => {
      toast.success("Meta salva com sucesso.");
      setTitle("");
      setNotes("");
      await client.invalidateQueries({ queryKey: ["pec-acs", "goals"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteGoal = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/local/acs/goals/${id}`, { method: "DELETE", cache: "no-store" });
      if (response.status === 401) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        throw new Error("Sua sessão expirou.");
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? "Não foi possível excluir a meta.");
      }
    },
    onSuccess: async () => {
      toast.success("Meta removida.");
      await client.invalidateQueries({ queryKey: ["pec-acs", "goals"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function submitGoal(customPayload?: Record<string, unknown>) {
    if (customPayload) {
      createGoal.mutate(customPayload);
      return;
    }
    const professional = scopeChoice.startsWith("prof:")
      ? agents.find(item => item.id === scopeChoice.slice(5))
      : undefined;
    const chosenArea = scopeChoice.startsWith("area:") ? scopeChoice.slice(5) : undefined;
    createGoal.mutate({
      cnes,
      ine,
      month,
      title: title.trim(),
      metric,
      target: Number(target),
      professionalId: professional?.id ?? null,
      professionalName: professional?.name ?? null,
      area: chosenArea ?? null,
      notes: notes.trim() || undefined,
    });
  }

  return (
    <div className="space-y-4">
      <Data query={goalsQuery} title="Não foi possível carregar as metas da equipe">{goalsData => {
        const list = goalsData.goals;
        const achievedCount = list.filter(item => item.achieved).length;
        const avgProgress = list.length
          ? Math.round(list.reduce((sum, item) => sum + item.progressPercent, 0) / list.length)
          : 0;
        return (
          <>
            <Metrics items={[
              ["Metas cadastradas", list.length],
              ["Metas atingidas", achievedCount],
              ["Progresso médio (%)", avgProgress],
              ["Realizadas na competência", data.period.coverage === "outside" ? null : data.totals.completed],
            ]} />
            {isAdmin && (
              <Card className="shadow-none">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-semibold leading-snug"><Plus className="size-4 text-primary" aria-hidden="true" /> Nova meta da equipe</h2>
                    <CardDescription>Defina metas operacionais de visitas realizadas, registradas ou taxa de realização calculadas automaticamente sobre o PEC.</CardDescription>
                  </div>
                  {list.length === 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={touchTarget}
                      disabled={createGoal.isPending}
                      onClick={() => submitGoal({
                        cnes,
                        ine,
                        month,
                        title: "Meta mensal padrão de visitas realizadas",
                        metric: "completed",
                        target: Math.max(10, data.totals.completed || 50),
                        notes: "Referência inicial calculada para acompanhamento da equipe.",
                      })}
                    >
                      Criar meta padrão da equipe
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  <form
                    className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                    onSubmit={event => {
                      event.preventDefault();
                      submitGoal();
                    }}
                  >
                    <label className="space-y-1 text-sm font-medium sm:col-span-2">
                      Título da meta
                      <Input
                        required
                        minLength={3}
                        maxLength={100}
                        placeholder="Ex. Visitas realizadas na microárea 01"
                        value={title}
                        onChange={event => setTitle(event.target.value)}
                      />
                    </label>
                    <Field label="Indicador" value={metric} onChange={value => {
                      const next = value as AcsGoalMetric;
                      setMetric(next);
                      if (next === "completion_rate" && Number(target) > 100) setTarget("80");
                    }}>
                      <option value="completed">Visitas realizadas</option>
                      <option value="recorded">Visitas registradas</option>
                      <option value="completion_rate">Taxa de realização (%)</option>
                    </Field>
                    <label className="space-y-1 text-sm font-medium">
                      {metric === "completion_rate" ? "Alvo (%)" : "Alvo (visitas)"}
                      <Input
                        type="number"
                        required
                        min={1}
                        max={metric === "completion_rate" ? 100 : 100000}
                        value={target}
                        onChange={event => setTarget(event.target.value)}
                      />
                    </label>
                    <Field label="Escopo da meta" value={scopeChoice} onChange={setScopeChoice}>
                      <option value="team">Toda a equipe ({data.totals.completed} realizadas)</option>
                      {agents.filter(agent => Boolean(agent.id)).map(agent => (
                        <option key={agent.id!} value={`prof:${agent.id!}`}>
                          ACS: {agent.name ?? "Sem nome"} ({agent.completed} realizadas)
                        </option>
                      ))}
                      {areas.filter(item => item !== "unknown").map(areaCode => (
                        <option key={areaCode} value={`area:${areaCode}`}>
                          Microárea: {formatArea(areaCode)}
                        </option>
                      ))}
                    </Field>
                    <label className="space-y-1 text-sm font-medium sm:col-span-2">
                      Observação (opcional)
                      <Input
                        maxLength={300}
                        placeholder="Critério ou prioridade clínica…"
                        value={notes}
                        onChange={event => setNotes(event.target.value)}
                      />
                    </label>
                    <div className="flex items-end">
                      <Button type="submit" className="w-full" disabled={createGoal.isPending || title.trim().length < 3}>
                        {createGoal.isPending ? "Salvando…" : "Salvar meta"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
            <Card className="shadow-none">
              <CardHeader>
                <h2 className="text-lg font-semibold leading-snug">Acompanhamento das metas</h2>
                <CardDescription>Progresso apurado em tempo real com base nas visitas da competência {formatCompetence(month)}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {list.length ? list.map(goal => {
                  const barColor = goal.achieved
                    ? "bg-status-ok"
                    : goal.progressPercent >= 50
                      ? "bg-primary"
                      : "bg-status-warn";
                  const unitSuffix = goal.metric === "completion_rate" ? "%" : "";
                  const scopeLabel = goal.professionalName
                    ? `ACS: ${goal.professionalName}`
                    : goal.area
                      ? `Microárea ${formatArea(goal.area)}`
                      : "Toda a equipe";
                  return (
                    <div key={goal.id} className="rounded-lg border bg-card p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-foreground">{goal.title}</h3>
                            <Badge variant="outline">{goalMetricLabels[goal.metric]}</Badge>
                            <Badge variant="outline" className="bg-muted">{scopeLabel}</Badge>
                            {goal.achieved
                              ? <StatusPill tone="ok">Atingida</StatusPill>
                              : <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-accent px-2 py-0.5 text-xs font-medium text-primary">
                                <Clock3 className="size-3.5" aria-hidden="true" />Em andamento
                              </span>}
                          </div>
                          {goal.notes && <p className="text-xs text-muted-foreground">{goal.notes}</p>}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {formatPecNumber.format(goal.currentValue)}{unitSuffix} / {formatPecNumber.format(goal.target)}{unitSuffix} ({formatPecNumber.format(goal.progressPercent)}%)
                          </span>
                          {isAdmin && (
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className={`text-destructive-text hover:bg-destructive/10 hover:text-destructive-text ${touchTarget}`}
                                  disabled={deleteGoal.isPending}
                                  aria-label={`Excluir meta ${goal.title}`}
                                >
                                  <Trash2 className="size-4" aria-hidden="true" /> Excluir
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Excluir a meta "{goal.title}"?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    A meta deixa de ser acompanhada por toda a equipe. Esta ação não pode ser desfeita.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction
                                    className={buttonVariants({ variant: "destructive" })}
                                    onClick={() => deleteGoal.mutate(goal.id)}
                                  >
                                    Excluir meta
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </div>
                      </div>
                      <div
                        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-label={`Progresso da meta ${goal.title}`}
                        aria-valuenow={Math.min(100, goal.progressPercent)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuetext={`${formatPecNumber.format(goal.currentValue)}${unitSuffix} de ${formatPecNumber.format(goal.target)}${unitSuffix}, ${formatPecNumber.format(goal.progressPercent)}%`}
                      >
                        <div
                          className={`h-full w-full origin-left transition-transform motion-reduce:transition-none ${barColor}`}
                          style={{ transform: `scaleX(${Math.max(0, Math.min(100, goal.progressPercent)) / 100})` }}
                        />
                      </div>
                    </div>
                  );
                }) : (
                  <Empty>Nenhuma meta cadastrada para esta equipe e competência. {isAdmin ? "Use o formulário acima para definir a primeira meta." : ""}</Empty>
                )}
              </CardContent>
            </Card>
          </>
        );
      }}</Data>
    </div>
  );
}

function ScopedAcs({ directory, page, tab }: { directory: Directory; page: typeof pages[number]; tab?: AcsTab }) {
  const [search, setSearch] = useSearchParams();
  const preferred = directory.teams.find(team => team.typeCode === "70" && team.hasRoster) ?? directory.teams[0];
  const cnes = directory.teams.some(team => team.cnes === search.get("cnes")) ? search.get("cnes") : preferred?.cnes;
  const unitTeams = directory.teams.filter(team => team.cnes === cnes);
  const team = unitTeams.find(team => team.ine === (search.get("ine") ?? preferred?.ine)) ?? unitTeams[0];
  const units = [...new Map(directory.teams.map(team => [team.cnes, team.unitName]))];
  const month = search.get("competencia") ?? directory.defaultMonth;
  const competence = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= directory.minMonth && month <= directory.maxMonth
    ? month : directory.defaultMonth;
  const scopeSearch = new URLSearchParams(team ? { cnes: team.cnes, ine: team.ine, competencia: competence } : undefined);
  const apiScope = new URLSearchParams(team ? { cnes: team.cnes, ine: team.ine, month: competence } : undefined);
  const overview = useAcsData<Overview>("overview", apiScope, Boolean(team));
  const ranking = page.path === "/acs/ranking" || tab === "producao";
  const performance = tab === "desempenho";
  const timeline = page.path === "/acs/timeline" || tab === "visitas" || tab === "historico" || performance;
  const filterVisits = timeline && !performance;
  const tasks = page.path === "/acs/tarefas" || tab === "tarefas";
  const map = tab === "mapa";
  const area = search.get("microarea") ?? "";
  const cbo = search.get("cbo") ?? "";
  const professional = search.get("profissional") ?? "";
  const day = search.get("data") ?? "";
  const outcome = search.get("desfecho") ?? "";
  const taskStatus = search.get("situacao") ?? "open";
  const currentPage = search.get("pagina") ?? "1";
  const apiParams = new URLSearchParams(apiScope);
  if (area && (ranking || filterVisits || tasks || map)) apiParams.set("area", area);
  if (cbo && (ranking || filterVisits || map)) apiParams.set("cbo", cbo);
  if ((timeline || map) && professional) apiParams.set("professional", professional);
  if (filterVisits && day) apiParams.set("day", day);
  if (filterVisits && outcome) apiParams.set("outcome", outcome);
  if (tasks) apiParams.set("status", taskStatus);
  if (timeline || tasks) apiParams.set("page", currentPage);

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(search);
    for (const [name, entry] of scopeSearch) next.set(name, entry);
    if (key !== "pagina") next.delete("pagina");
    if (value) next.set(key, value);
    else next.delete(key);
    setSearch(next);
  }

  function chooseScope(chosen: Directory["teams"][number] | undefined, chosenMonth: string) {
    if (chosen) setSearch({ cnes: chosen.cnes, ine: chosen.ine, competencia: chosenMonth, ...(tab && tab !== "visitas" ? { aba: tab } : {}) });
  }

  const areas = new Set(overview.data?.areas.map(item => item.area));
  if (area) areas.add(area);
  const agents = overview.data?.professionals.filter(item => item.id) ?? [];
  const selectedAgent = agents.find(item => item.id === professional);

  return (
    <>
      {team ? (
        <>
          <Card className="shadow-none">
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Unidade" value={team.cnes} onChange={value => chooseScope(directory.teams.find(item => item.cnes === value), competence)}>
                {units.map(([code, label]) => <option key={code} value={code}>{label} · CNES {code}</option>)}
              </Field>
              <Field label="Equipe" value={team.ine} onChange={value => chooseScope(unitTeams.find(item => item.ine === value), competence)}>
                {unitTeams.map(item => <option key={item.ine} value={item.ine}>{item.name} · INE {item.ine}</option>)}
              </Field>
              <CompetenceSelect min={directory.minMonth} max={directory.maxMonth} value={competence}
                onChange={selected => {
                  if (selected && selected >= directory.minMonth && selected <= directory.maxMonth) chooseScope(team, selected);
                }} />
              {(ranking || filterVisits || tasks || map) && <Field label="Microárea da visita" value={area} onChange={value => setFilter("microarea", value)}>
                <option value="">Todas</option>
                {[...areas].map(value => <option key={value} value={value}>{formatArea(value)}</option>)}
              </Field>}
              {(timeline || map) &&
                <Field label="Profissional da visita" value={professional} onChange={value => setFilter("profissional", value)}>
                  <option value="">{performance ? "Selecione um ACS" : "Todos"}</option>
                  {agents.map(item => <option key={item.id} value={item.id!}>{item.name ?? "Nome indisponível"}</option>)}
                  {professional && !agents.some(item => item.id === professional) &&
                    <option value={professional}>Profissional selecionado</option>}
                </Field>}
              {tasks && <Field label="Situação operacional" value={taskStatus} onChange={value => setFilter("situacao", value)}>
                <option value="open">Pendentes</option><option value="completed">Concluídas</option><option value="all">Todas</option>
              </Field>}
              {/* No celular, ocupação, data e desfecho ficam atrás de "Mais filtros" para o resultado aparecer antes. */}
              {(ranking || filterVisits || map) && <MoreFilters active={[cbo, filterVisits ? day : "", filterVisits ? outcome : ""].filter(Boolean).length}>
                <Field label="Ocupação" value={cbo} onChange={value => setFilter("cbo", value)}>
                  <option value="">ACS e TACS</option>
                  {Object.entries(cboLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Field>
                {filterVisits && <>
                  <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
                    Data da visita
                    <Input type="date" value={day} min={`${competence}-01`}
                      max={overview.data?.period.asOf ?? directory.today}
                      onChange={event => {
                        const selected = event.target.value;
                        if (!selected || selected.startsWith(`${competence}-`) && selected <= directory.today) setFilter("data", selected);
                      }} />
                  </label>
                  <Field label="Desfecho no PEC" value={outcome} onChange={value => setFilter("desfecho", value)}>
                    <option value="">Todos</option>
                    {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </Field>
                </>}
              </MoreFilters>}
            </CardContent>
          </Card>
          <Data query={overview} title="Não foi possível carregar o resumo de visitas da equipe"
            scope={`${team.unitName} · ${team.name} · competência ${formatCompetence(competence)}`}>{data => (
            <>

              {tab === "acs" && <AcsWithVisits data={data} scope={scopeSearch} />}
              {tab === "comparativo" && <AcsComparison current={data} scope={apiScope} month={competence} minMonth={directory.minMonth} />}
              {tab === "auditoria" && <OverviewContent data={data} scopeSearch={scopeSearch} />}
              {tab === "metas" && (
                <AcsGoals
                  cnes={team.cnes}
                  ine={team.ine}
                  month={competence}
                  data={data}
                  areas={[...areas]}
                  agents={agents}
                />
              )}
              {performance && (selectedAgent ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm">
                    <span>
                      <strong>{selectedAgent.name ?? "Profissional selecionado"}</strong> · Taxa de realização:{" "}
                      <strong className="tabular-nums">{completionRate(selectedAgent.completed, selectedAgent.recorded)}</strong>
                    </span>
                    <Button type="button" size="sm" variant="outline" className={touchTarget} onClick={() => setFilter("profissional", "")}>
                      Trocar ACS
                    </Button>
                  </div>
                  <Metrics items={[
                    ["Visitas registradas", selectedAgent.recorded], ["Realizadas", selectedAgent.completed],
                    ["Ausências", selectedAgent.absent], ["Recusas", selectedAgent.refused],
                  ]} />
                </div>
              ) : (
                <div className="space-y-3">
                  <Empty>Selecione um ACS para consultar o desempenho.</Empty>
                  {agents.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {agents.filter(agent => Boolean(agent.id)).map(agent => (
                        <Button
                          key={agent.id!}
                          type="button"
                          size="sm"
                          variant="outline"
                          className={`tabular-nums ${touchTarget}`}
                          onClick={() => setFilter("profissional", agent.id!)}
                        >
                          {agent.name ?? "Nome indisponível"} ({number(agent.completed)}/{number(agent.recorded)})
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </>
          )}</Data>
          {ranking && <AcsRanking params={apiParams} title={tab === "producao" ? "Produção por ACS" : undefined} />}
          {timeline && (!performance || professional) && <AcsTimeline params={apiParams} setPage={value => setFilter("pagina", String(value))} />}
          {tasks && <AcsTasks params={apiParams} setPage={value => setFilter("pagina", String(value))} />}
          {map && <AcsVisitMap params={apiParams} />}
        </>
      ) : <Empty>Nenhuma equipe ativa encontrada no PEC local.</Empty>}
    </>
  );
}

export function PecAcsPage() {
  const { pathname } = useLocation();
  const [search, setSearch] = useSearchParams();
  const page = pages.find(item => item.path === pathname.replace(/\/$/, "")) ?? pages[0];
  const directory = useAcsData<Directory>("directory");
  const tab = acsTabs.find(item => item.id === search.get("aba"))?.id ?? "visitas";
  function selectTab(value: string) {
    const next = new URLSearchParams(search);
    if (value === "visitas") next.delete("aba");
    else next.set("aba", value);
    for (const key of ["pagina", "data", "desfecho", "profissional", "cbo", "microarea"]) next.delete(key);
    setSearch(next);
  }
  return (
    <div className="min-h-screen bg-background">
      <ModuleHeader title={page.title} icon={page.icon} />
      <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-5 sm:px-6 md:py-6 lg:px-8">
        {page.path === "/acs" ? <Tabs value={tab} onValueChange={selectTab}>
          {/* Uma linha só: no celular rola de lado (sem quatro linhas quebradas); com toque, cada aba tem 44px. */}
          <TabsList className="h-auto w-full max-w-full flex-nowrap justify-start overflow-x-auto border md:w-auto md:flex-wrap" aria-label="Gestão ACS">
            {acsTabs.map(({ id, label, icon: TabIcon }) => (
              <TabsTrigger key={id} value={id} className="shrink-0 gap-2 pointer-coarse:h-11 pointer-coarse:px-4"><TabIcon className="size-4" aria-hidden="true" />{label}</TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={tab} className="mt-6 space-y-4">
            <Data query={directory} title="Não foi possível carregar unidades e equipes do PEC">{data => tab === "visitas" || tab === "historico"
              ? <VisitsWorkspace key={tab} directory={data} initial={search} mode={tab === "historico" ? "history" : "visits"} />
              : tab === "busca-ativa"
                ? <AcsActiveSearchWorkspace directory={data} />
                : <ScopedAcs directory={data} page={page} tab={tab} />}</Data>
          </TabsContent>
        </Tabs> : <Data query={directory} title="Não foi possível carregar unidades e equipes do PEC">{data => page.path === "/acs/timeline" ? <VisitsWorkspace directory={data} initial={search} /> : <ScopedAcs directory={data} page={page} />}</Data>}
      </div>
    </div>
  );
}
