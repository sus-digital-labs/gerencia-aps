import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ChartNoAxesCombined, ChevronDown, Info } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { firstApsCompetence } from "@shared/aps-competence";
import { divergenceIndicators, oralHealthIndicatorCodes } from "@shared/indicator-divergences";
import { csvCell } from "@shared/local-csv";
import { useAuth } from "@/_core/hooks/useAuth";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { loadIndicatorDivergences } from "../../../backend/local/indicator-divergences";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { feedbackScopedHref } from "./feedback";
import { formatPecNumber, pecJson, usePecScope } from "./pec";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ScrollCue } from "@/components/indicators/ScrollCue";
import { pendingIcon, StatusChip, type StatusTone } from "@/components/indicators/StatusChip";
import { StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";

type DivergenceReport = Awaited<ReturnType<typeof loadIndicatorDivergences>>;
type Comparison = DivergenceReport["rows"][number];
const monthNames = Array.from({ length: 12 }, (_, index) => {
  const name = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2025, index, 1)));
  return { label: name[0].toUpperCase() + name.slice(1), value: String(index + 1).padStart(2, "0") };
});
/** Select nativo com a mesma geometria do gatilho Radix (36px, borda de campo, anel de foco azul). */
const selectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-sm font-normal text-foreground shadow-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11";
const sourceMessages = {
  AVAILABLE: "",
  MISSING_SOURCE: "Os resultados oficiais do Siaps ainda precisam ser importados.",
  INVALID_SOURCE: "O arquivo de resultados do Siaps precisa ser corrigido.",
};

function statusText(row: Comparison) {
  if (row.status === "MATCH") return "Coincidente";
  if (row.status === "DIVERGENT") return "Divergente";
  if (!row.pec && !row.siaps) return "PEC e Siaps pendentes";
  return row.pec ? "Siaps pendente" : "PEC pendente";
}

function statusTone(row: Comparison): StatusTone {
  if (row.status === "MATCH") return "ok";
  if (row.status === "DIVERGENT") return "warn";
  return "neutral";
}

function exportComparison(report: DivergenceReport, team: PecTeam) {
  const header = ["Indicador", "Competência", "Unidade de saúde", "CNES", "Equipe", "INE", "PEC (%)", "Siaps (%)",
    "Diferença (p.p.)", "Situação", "Numerador PEC", "Denominador PEC", "Numerador Siaps", "Denominador Siaps",
    "Dados do PEC até", "Exportação do Siaps", "Observação PEC"];
  const rows = report.rows.map(row => [divergenceIndicators[report.scope.code], row.month, team.unitName, team.cnes, team.name,
    team.ine, row.pec?.value, row.siaps?.value, row.difference, statusText(row), row.pec?.numerator, row.pec?.denominator,
    row.siaps?.numerator, row.siaps?.denominator, row.sourceThrough, row.siaps?.exportedAt, row.pecReason]);
  const csv = `\uFEFF${[header, ...rows].map(row => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `divergencia-dados-indicadores-${report.scope.code}-${report.rows[0].month.slice(0, 4)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function displayDate(value: string | null | undefined) {
  return value ? value.split("-").reverse().join("/") : "—";
}

export function IndicatorDivergencesPage() {
  const scope = usePecScope();
  const { user } = useAuth();
  const [search, setSearch] = useSearchParams();
  const monthCount = useId();
  const { team } = scope;
  const years = Array.from({ length: Math.max(0, Number(scope.currentMonth.slice(0, 4)) - Number(firstApsCompetence.slice(0, 4)) + 1) },
    (_, index) => String(Number(scope.currentMonth.slice(0, 4)) - index));
  const requestedYear = search.get("ano") ?? scope.month.slice(0, 4);
  const year = years.includes(requestedYear) ? requestedYear : years[0] ?? "";
  const rawMonths = search.has("ano") ? search.getAll("mes") : [scope.month.slice(5)];
  const available = monthNames.filter(({ value }) => `${year}-${value}` >= firstApsCompetence && `${year}-${value}` <= scope.currentMonth);
  const months = available.filter(({ value }) => rawMonths.includes(value)).slice(0, 4);
  const code = oralHealthIndicatorCodes.find(item => item === search.get("indicador"));
  const params = new URLSearchParams({ cnes: team?.cnes ?? "", ine: team?.ine ?? "", code: code ?? "" });
  for (const { value } of months) params.append("month", `${year}-${value}`);
  const report = useQuery({
    queryKey: ["pec-indicator-divergences", params.toString()],
    enabled: Boolean(team && code && months.length), retry: false,
    queryFn: ({ signal }) => pecJson<DivergenceReport>("indicadores/divergencias", params, signal),
  });

  function setPeriod(nextYear: string, nextMonths: string[]) {
    setSearch(previous => {
      const next = new URLSearchParams(previous);
      next.set("ano", nextYear);
      next.delete("mes");
      for (const value of nextMonths) next.append("mes", value);
      const latest = [...nextMonths].sort().at(-1);
      if (latest) next.set("competencia", `${nextYear}-${latest}`);
      return next;
    });
  }

  const triggerText = useId();
  const exportReason = useId();
  const missing = !code ? "Selecione um indicador para consultar." : !months.length ? "Selecione ao menos um mês para consultar." : null;
  const exportBlocked = !team ? "Selecione uma equipe de Saúde Bucal para exportar."
    : missing ? missing.replace("consultar", "exportar")
    : report.isPending ? "Aguarde a consulta terminar para exportar."
    : !report.data?.rows.length ? "Não há resultados para exportar neste período." : null;

  return <div className="min-h-screen">
    <PageHeader icon={ChartNoAxesCombined} title="Divergência Dados Indicadores"
      subtitle="Compare os resultados de Saúde Bucal entre o Prontuário Eletrônico e o Siaps."
      back={{ to: feedbackScopedHref("/feedback/indicadores-aps", scope.linkParams), label: "Voltar para Indicadores APS" }}
      onRefresh={() => void report.refetch()} refreshing={report.isFetching} refreshDisabled={!team || !code || !months.length} />
    <section className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
        teams={scope.unitTeams.map(item => ({ id: item.ine, name: item.name }))} onReset={() => setSearch({})}
        pecScope maxCompetence={scope.currentMonth} hidePeriod>
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto]">
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Indicadores
            <select className={selectClass} value={code ?? ""} onChange={event => {
              const value = event.target.value;
              setSearch(previous => {
                const next = new URLSearchParams(previous);
                if (value) next.set("indicador", value);
                else next.delete("indicador");
                return next;
              });
            }}>
              <option value="">Selecione um indicador</option>
              {Object.entries(divergenceIndicators).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className="grid min-w-0 gap-1">
            <span className="text-xs font-semibold text-muted-foreground">Meses</span>
            <Popover>
              <PopoverTrigger asChild>
                {/* O nome "Meses" fica fixo (QA e leitores de tela); os meses escolhidos e a contagem entram na descrição. */}
                <Button type="button" variant="outline" className="w-full min-w-0 justify-between font-normal max-sm:min-h-11" disabled={!available.length}
                  aria-label="Meses" aria-describedby={`${triggerText} ${monthCount}`}>
                  <span id={triggerText} className="truncate">{months.map(item => item.label).join(", ") || "Selecione os meses"}</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="grid grid-cols-2 gap-3">
                {available.map(({ label, value }) => {
                  const selected = months.some(item => item.value === value);
                  return <label key={value} className="flex min-h-8 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-primary" checked={selected} disabled={!selected && months.length === 4} onChange={event => {
                      const values = months.map(item => item.value);
                      setPeriod(year, event.target.checked ? [...values, value] : values.filter(item => item !== value));
                    }} />{label}
                  </label>;
                })}
              </PopoverContent>
            </Popover>
            <span id={monthCount} aria-live="polite" className="text-xs font-normal tabular-nums text-muted-foreground">{months.length} de 4 meses selecionados</span>
          </div>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Ano
            <select className={`${selectClass} tabular-nums`} value={year} disabled={!years.length} onChange={event => {
              const chosen = event.target.value;
              setPeriod(chosen, months.map(item => item.value).filter(value => `${chosen}-${value}` <= scope.currentMonth));
            }}>
              {years.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="grid gap-1 sm:pt-5">
            <Button type="button" className="max-sm:min-h-11 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={Boolean(exportBlocked)}
              aria-describedby={exportBlocked ? exportReason : undefined}
              onClick={() => { if (team && report.data) exportComparison(report.data, team); }}>
              <ArrowDownToLine aria-hidden="true" />Exportar
            </Button>
            {exportBlocked && <span id={exportReason} className="max-w-56 text-xs text-muted-foreground">{exportBlocked}</span>}
          </div>
        </div>
      </GlobalFilters>
      {scope.directory.isPending && <StatsRowSkeleton count={2} label="Carregando equipes de Saúde Bucal…" />}
      {scope.directory.error && <PecErrorNotice error={scope.directory.error} failedAt={scope.directory.errorUpdatedAt}
        onRetry={() => void scope.directory.refetch()} retrying={scope.directory.isFetching} />}
      {scope.directory.isSuccess && !team && <EmptyState>Nenhuma equipe de Saúde Bucal disponível para seu perfil.</EmptyState>}
      {team && missing && <EmptyState>{missing}</EmptyState>}
      {team && code && months.length > 0 && report.isPending && <TableSkeleton rows={months.length} columns={7} label="Consultando os resultados…" />}
      {report.error && <PecErrorNotice error={report.error} failedAt={report.errorUpdatedAt} onRetry={() => void report.refetch()} retrying={report.isFetching} />}
      {report.data && !report.data.rows.length && <EmptyState>Não há resultados do PEC nem do Siaps para os meses escolhidos.</EmptyState>}
      {report.data && report.data.rows.length > 0 && <Card className="shadow-none"><CardContent className="space-y-4 p-4">
        <ScrollCue><Table aria-label="Comparação PEC e Siaps">
          <TableHeader><TableRow>
            <TableHead>Competência</TableHead><TableHead className="text-right">PEC (%)</TableHead><TableHead className="text-right">Siaps (%)</TableHead>
            <TableHead className="text-right">Diferença (p.p.)</TableHead><TableHead>Situação</TableHead>
            <TableHead>Dados do PEC até</TableHead><TableHead>Exportação do Siaps</TableHead>
          </TableRow></TableHeader>
          <TableBody>{report.data.rows.map(row => <TableRow key={row.month}>
            <TableCell className="font-medium tabular-nums">{displayDate(row.month)}</TableCell>
            <TableCell className="text-right tabular-nums">{row.pec ? formatPecNumber.format(row.pec.value) : "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{row.siaps ? formatPecNumber.format(row.siaps.value) : "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{row.difference === null ? "—" : formatPecNumber.format(row.difference)}</TableCell>
            <TableCell><StatusChip tone={statusTone(row)} icon={statusTone(row) === "neutral" ? pendingIcon : undefined} label={statusText(row)} />
              {row.pecReason && <p className="mt-1 max-w-xs whitespace-normal text-xs text-muted-foreground">{row.pecReason}</p>}
            </TableCell>
            <TableCell className="tabular-nums">{displayDate(row.sourceThrough)}</TableCell><TableCell className="tabular-nums">{displayDate(row.siaps?.exportedAt)}</TableCell>
          </TableRow>)}</TableBody>
        </Table></ScrollCue>
        <p className="text-sm text-muted-foreground">Diferença em pontos percentuais calculada como PEC menos Siaps.</p>
        {report.data.sourceStatus !== "AVAILABLE" && <p role="status" className="text-sm">{sourceMessages[report.data.sourceStatus]}</p>}
        {user?.role === "admin" && <Link className="inline-flex min-h-6 items-center text-sm font-medium text-primary underline underline-offset-4 max-sm:min-h-11" to="/administracao/importar-dados">
          Importar resultados de Saúde Bucal do Siaps
        </Link>}
      </CardContent></Card>}
    </section>
  </div>;
}

/** Estado vazio no mesmo cartão das outras telas: diz o que falta para a consulta acontecer. */
function EmptyState({ children }: { children: ReactNode }) {
  return <p role="status" className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
    <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{children}
  </p>;
}
