import { useState, type FormEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock, Download, FileText, Inbox, Lock, RefreshCw, XCircle, type LucideIcon } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { firstApsCompetence } from "@shared/aps-competence";
import { INDICATOR_NAMES, OPERATIONAL_METRIC_CODES } from "@shared/aps-indicators";
import { reportRequirement, reportScreenAnyOf, type Requirement } from "@shared/rbac-access";
import { useAuth } from "@/_core/hooks/useAuth";
import { allows } from "@/lib/access";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ReportData, ReportKind, ReportSection, ReportStatus } from "../../../backend/local/reports-data";
import { formatPecNumber, pecJson, usePecScope } from "./pec";
import {
  ageGroupOptions, diagnosisSystems, groupsFor, loadReportModels, readReportView, reportFromPath, reports, sources, storeReportModels,
  type OptionMap, type ReportView, type SavedReport,
} from "./reports-options";
import { TableSkeleton } from "@/components/loading/skeletons";
import { CompetenceSelect, EmptyValue, PageHeader, ScrollCue, plural, selectClass } from "./feedback";

// Situação sempre com ícone e palavra, nos tokens de situação do index.css (tinta clara da cor com o texto escuro da mesma cor,
// que também tem valor no tema noturno).
const reportStatus: Record<ReportStatus, { label: string; colors: string; icon: LucideIcon }> = {
  READY: { label: "Observado no PEC", colors: "bg-status-ok/15 text-status-ok-text", icon: CheckCircle2 },
  PARTIAL: { label: "Evidência parcial", colors: "bg-status-warn/20 text-status-warn-text", icon: AlertCircle },
  NO_DATA: { label: "Sem registros", colors: "bg-muted text-muted-foreground", icon: Inbox },
  SOURCE_PENDING: { label: "Fonte pendente", colors: "bg-status-warn/20 text-status-warn-text", icon: Clock },
  API_UNAVAILABLE: { label: "Consulta indisponível", colors: "bg-status-danger/10 text-destructive-text", icon: XCircle },
};
const formatMonth = (month: string) => month.split("-").reverse().join("/");
const metricOptions = Object.fromEntries(OPERATIONAL_METRIC_CODES.map(code => [code, `${code} · ${INDICATOR_NAMES[code]}`]));
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bahia" });
const reportHref = (kind: ReportKind, scope: string) => `/relatorios/${kind}${scope ? `?${scope}` : ""}`;

function Control({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">{label}{children}</label>;
}

function Options({ options }: { options: OptionMap }) {
  return <>{Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;
}

/** Acesso RBAC aos relatórios: os tipos visíveis e a checagem das exigências que o servidor aplica às rotas de dados. */
function useReportAccess() {
  const { user } = useAuth();
  const has = (requirement: Requirement) => allows(user, requirement);
  const kinds = (Object.keys(reports) as ReportKind[]).filter(kind => has([reportScreenAnyOf(kind)]));
  return { has, kinds, canExport: has([["feature:reports-export"]]) };
}

// No celular os tipos ficam numa faixa única que rola na horizontal (com esmaecido na borda); a partir de sm, quebram em linhas.
function ReportNav({ active, scope }: { active?: ReportKind; scope: string }) {
  const { kinds } = useReportAccess();
  return (
    <ScrollCue className="border-b border-border" fadeClassName="from-background">
    <nav aria-label="Tipos de relatório" className="flex snap-x snap-mandatory flex-nowrap gap-1.5 overflow-x-auto px-1 pb-2 pt-1 sm:flex-wrap sm:overflow-visible">
      {kinds.map(kind => (
        <Link key={kind} to={reportHref(kind, scope)} aria-current={active === kind ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 snap-start items-center whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9 ${active === kind
            ? "bg-accent font-semibold text-primary"
            : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
          {reports[kind].label}
        </Link>
      ))}
    </nav>
    </ScrollCue>
  );
}

function formatDate(date: string) {
  return date.split("-").reverse().join("/");
}

function ReportSectionCard({ section, onRetry, retrying, compact }: { section: ReportSection; onRetry: () => void; retrying: boolean; compact: boolean }) {
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const status = reportStatus[section.status];
  const StatusIcon = status.icon;
  const pages = Math.ceil(section.rows.length / pageSize);
  const rows = section.rows.slice((page - 1) * pageSize, page * pageSize);
  const unavailable = section.status === "API_UNAVAILABLE";
  // Resultado de uma linha e uma coluna numérica (ex.: "Registros / 1") vira número em destaque, não tabela de uma célula.
  const single = section.rows.length === 1 && section.columns.length === 1 && typeof section.rows[0][section.columns[0].key] === "number"
    ? { label: section.columns[0].label, value: section.rows[0][section.columns[0].key] as number } : null;
  const chip = <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${status.colors}`}><StatusIcon className="size-3.5 shrink-0" aria-hidden="true" />{status.label}</span>;

  // Com várias fontes fora do ar, o aviso acima da grade diz isso uma vez e cada cartão fica numa linha.
  if (compact) return (
    <Card className="min-w-0 border-border shadow-none">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 py-3">
        <CardTitle className="text-base leading-snug"><h2>{section.title}</h2></CardTitle>{chip}
      </CardHeader>
    </Card>
  );

  return (
    <Card className="min-w-0 overflow-hidden border-border shadow-none">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="text-base leading-snug"><h2>{section.title}</h2></CardTitle>
          {chip}
        </div>
        {(section.firstObserved || section.lastObserved) && (
          <p className="text-xs text-muted-foreground">
            {section.firstObserved && <>Registros na instalação desde <time dateTime={section.firstObserved} className="tabular-nums">{formatDate(section.firstObserved)}</time></>}
            {section.firstObserved && section.lastObserved && " · "}
            {section.lastObserved && <>{section.firstObserved ? "último" : "Último"} registro na instalação em <time dateTime={section.lastObserved} className="tabular-nums">{formatDate(section.lastObserved)}</time></>}
          </p>
        )}
      </CardHeader>
      {(section.reason || rows.length > 0 || unavailable) && (
        <CardContent className="space-y-3">
          {section.reason && <p className="text-sm text-muted-foreground">{section.reason}</p>}
          {unavailable && <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={retrying} onClick={onRetry}
            aria-label={`Tentar novamente: ${section.title}`}>
            <RefreshCw className={`size-4 ${retrying ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" /> Tentar novamente
          </Button>}
          {single ? (
            <dl>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{single.label}</dt>
              <dd className="text-2xl font-bold leading-tight tabular-nums text-foreground">{formatPecNumber.format(single.value)}</dd>
            </dl>
          ) : rows.length > 0 && (
            <ScrollCue>
            <Table aria-label={section.title}>
              <TableHeader><TableRow>
                {section.columns.map(column => <TableHead key={column.key} scope="col"
                  className={typeof rows[0]?.[column.key] === "number" ? "text-right" : undefined}>{column.label}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>{rows.map((row, index) => (
                <TableRow key={(page - 1) * pageSize + index}>
                  {section.columns.map(({ key }) => (
                    <TableCell key={key} className={typeof row[key] === "number" ? "text-right font-medium tabular-nums" : "min-w-max"}>
                      {typeof row[key] === "number" ? formatPecNumber.format(row[key]) : row[key] ?? <EmptyValue />}
                    </TableCell>
                  ))}
                </TableRow>
              ))}</TableBody>
            </Table>
            </ScrollCue>
          )}
          {pages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
              <span aria-live="polite" className="tabular-nums">Página {page} de {pages} · {formatPecNumber.format(section.rows.length)} {plural(section.rows.length, "linha", "linhas")}</span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={page === 1}
                  aria-label={`Página anterior de ${section.title}`} onClick={() => setPage(page - 1)}>Anterior</Button>
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={page >= pages}
                  aria-label={`Próxima página de ${section.title}`} onClick={() => setPage(page + 1)}>Próxima</Button>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function ReportModels({ view, apply }: { view: ReportView; apply: (view: ReportView) => void }) {
  const [models, setModels] = useState(loadReportModels);
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function persist(next: SavedReport[], message: string) {
    setNotice("");
    setError("");
    try {
      storeReportModels(next);
      setModels(next);
      setNotice(message);
      return true;
    } catch {
      setError("O navegador não permitiu gravar a configuração do relatório.");
      return false;
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected && models.length >= 25) {
      setError("O navegador já tem 25 modelos. Escolha um modelo para atualizar ou excluir.");
      return;
    }
    if (!name.trim()) {
      setError("Nomeie o modelo antes de salvar.");
      return;
    }
    const model = { ...view, name: name.trim(), id: selected || crypto.randomUUID() };
    const next = selected ? models.map(item => item.id === selected ? model : item) : [...models, model];
    if (persist(next, "Modelo salvo neste navegador.")) setSelected(model.id);
  }

  function choose(id: string) {
    const model = models.find(item => item.id === id);
    setSelected(model?.id ?? "");
    setName(model?.name ?? "");
    setNotice("");
    setError("");
    if (model) apply(model);
  }

  function remove() {
    if (persist(models.filter(item => item.id !== selected), "Modelo excluído deste navegador.")) {
      setSelected("");
      setName("");
    }
  }

  return (
    <Card className="border-border shadow-none">
      <CardHeader className="space-y-1">
        <CardTitle className="text-base"><h2>Modelos deste navegador</h2></CardTitle>
        <p className="text-sm text-muted-foreground">Ficam neste computador e são visíveis a quem usar este navegador. Em outro computador, os modelos não aparecem.</p>
      </CardHeader>
      <CardContent className="space-y-2">
        <form className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]" onSubmit={save}>
          <Control label="Modelo salvo"><select className={selectClass} value={selected} onChange={event => choose(event.target.value)}>
            <option value="">Novo modelo</option>
            {models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
          </select></Control>
          <Control label="Nome do modelo"><Input required maxLength={70} value={name} onChange={event => setName(event.target.value)} /></Control>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary">{selected ? "Atualizar modelo" : "Salvar modelo"}</Button>
            {selected && <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" className="text-destructive-text hover:text-destructive-text">Excluir modelo</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir o modelo “{models.find(item => item.id === selected)?.name ?? name}” deste navegador?</AlertDialogTitle>
                  <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={remove}>Excluir modelo</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>}
          </div>
        </form>
        <p className="text-xs text-muted-foreground">A configuração usa a unidade, a equipe e a competência selecionadas quando você abre o modelo.</p>
        {notice && <p role="status" className="flex items-start gap-1.5 text-sm text-status-ok-text"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{notice}</p>}
        {error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
      </CardContent>
    </Card>
  );
}

function ReportPage({ kind }: { kind: ReportKind }) {
  const [search, setSearch] = useSearchParams();
  const scope = usePecScope();
  const view = readReportView(kind, search);
  const groups = groupsFor(kind, view.source);
  const byIndicator = kind === "comparativo" ? view.groupBy !== "microarea" : kind === "personalizados" && view.source === "indicadores";
  const byDiagnosis = kind === "incidencia" || (kind === "personalizados" && view.source === "diagnosticos");
  const teamSeries = byIndicator && view.groupBy === "tempo";
  const compareTeams = byIndicator && view.groupBy === "equipes";
  const cnes = scope.team?.cnes ?? "";
  const requestedIne = search.get("ine");
  const ine = scope.unitTeams.find(team => team.ine === requestedIne)?.ine ?? (teamSeries ? scope.team?.ine ?? "" : "");
  const monthParam = search.get("competencia") ?? search.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) && monthParam >= firstApsCompetence && monthParam <= scope.currentMonth
    ? monthParam : scope.month;
  const apiParams = new URLSearchParams({ cnes, month });
  if (ine && !compareTeams) apiParams.set("ine", ine);
  if (groups) apiParams.set("groupBy", view.groupBy);
  if (byIndicator) apiParams.set("code", view.code);
  if (kind === "personalizados") apiParams.set("source", view.source);
  if (byDiagnosis) apiParams.set(kind === "personalizados" ? "system" : "source", view.system);
  if (kind === "producao" && view.faixaEtaria) apiParams.set("faixaEtaria", view.faixaEtaria);
  const access = useReportAccess();
  const allowed = access.has(reportRequirement(kind, Object.fromEntries(apiParams)));
  const allowedSources: OptionMap = Object.fromEntries(Object.entries(sources)
    .filter(([source]) => access.has(reportRequirement("personalizados", { source }))));
  const navParams = new URLSearchParams();
  if (cnes) navParams.set("cnes", cnes);
  if (ine) navParams.set("ine", ine);
  if (month) navParams.set("competencia", month);

  const reportQuery = useQuery({
    queryKey: ["pec-report", kind, apiParams.toString()],
    enabled: allowed && Boolean(cnes && month && (!teamSeries || ine)),
    retry: false,
    // Relatório pesado: vale 5 minutos e, ao trocar filtro, a tabela anterior fica na tela até a nova chegar.
    staleTime: 5 * 60_000, placeholderData: keepPreviousData,
    queryFn: ({ signal }) => pecJson<ReportData>(`reports/${kind}`, apiParams, signal),
  });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  function update(changes: Record<string, string>) {
    setExportError("");
    setSearch(current => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });
  }

  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch(`/api/local/reports/${kind}.csv?${apiParams}`, { cache: "no-store" });
      if (response.status === 401) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/csv")) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? "A exportação do relatório não pôde ser concluída.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `sus-analytics-${kind}-${month}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "A exportação do relatório falhou.");
    } finally {
      setExporting(false);
    }
  }

  const data = reportQuery.data;
  const canExport = data?.sections.some(section => section.rows.length > 0) ?? false;
  const productionTotals = (kind === "producao" || (kind === "personalizados" && view.source === "producao")) && view.groupBy === "total";
  const queryError = scope.directory.error ?? (allowed ? reportQuery.error : null);
  // Com keepPreviousData, a tabela anterior fica na tela enquanto o novo filtro carrega: ela é marcada como desatualizada.
  const refreshing = reportQuery.isPlaceholderData && reportQuery.isFetching;
  const unavailable = data?.sections.filter(section => section.status === "API_UNAVAILABLE") ?? [];
  const collapseUnavailable = unavailable.length >= 2;
  const unavailableReasons = [...new Set(unavailable.flatMap(section => section.reason ? [section.reason] : []))];
  const retry = () => void reportQuery.refetch();
  // O motivo aparece junto do botão desabilitado (aria-describedby), em vez de um botão mudo e apagado.
  const exportBlocked = !allowed ? "Este relatório não está liberado para o seu perfil."
    : !data ? "A exportação fica disponível quando a consulta terminar."
      : !canExport ? "Sem linhas para exportar nesta competência." : "";
  const exportHintId = `report-export-hint-${kind}`;
  // Um título para todas as abas: "Central de Relatórios" no h1 e o relatório ativo como subtítulo (h2).
  return (
    <div className="bg-background">
      {/* Faixa do topo do relatório (div, porque o PageHeader já é o <header> e header não se aninha). */}
      <div className="border-b border-border bg-card">
        <div className="sb360-ribbon h-1 w-full" aria-hidden="true" />
        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
          <PageHeader icon={FileText} title="Central de Relatórios" note={reports[kind].detail} actions={<>
            <Button type="button" variant="outline" disabled={scope.directory.isFetching || reportQuery.isFetching}
              onClick={() => void (allowed && cnes && month ? reportQuery.refetch() : scope.directory.refetch())}>
              <RefreshCw className={`size-4 ${reportQuery.isFetching || scope.directory.isFetching ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" /> Atualizar
            </Button>
            {access.canExport && <Button type="button" variant={exportBlocked ? "outline" : "default"} disabled={Boolean(exportBlocked) || exporting}
              className={exportBlocked ? "disabled:text-muted-foreground disabled:opacity-100" : undefined}
              aria-describedby={exportBlocked ? exportHintId : undefined} onClick={() => void download()}>
              <Download className="size-4" aria-hidden="true" /> {exporting ? "Gerando CSV…" : "Exportar CSV"}
            </Button>}
            {/* A dica de "aguarde a consulta" é passageira: fica só para leitor de tela, senão empurra as ações para outra
                linha e a página pula quando os dados chegam. Motivos que persistem (perfil, sem linhas) ficam visíveis. */}
            {access.canExport && exportBlocked && <p id={exportHintId} className={allowed && !data ? "sr-only" : "basis-full text-xs text-muted-foreground sm:text-right"}>{exportBlocked}</p>}
          </>}>
            <h2 className="text-lg font-semibold leading-snug text-foreground">{reports[kind].title}</h2>
          </PageHeader>
        </div>
      </div>
      <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6">
      <ReportNav active={kind} scope={navParams.toString()} />
      <Card className="border-border shadow-none">
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2 xl:grid-cols-3">
          <Control label="Unidade (CNES)"><select className={selectClass} disabled={!scope.units.length} value={cnes}
            onChange={event => update({ cnes: event.target.value, ine: "" })}>
            {!scope.units.length && <option value="">Unidade indisponível</option>}
            {scope.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name} · {unit.id}</option>)}
          </select></Control>
          <Control label="Equipe (INE)"><select className={selectClass} disabled={compareTeams || !scope.unitTeams.length} value={compareTeams ? "" : ine}
            onChange={event => update({ ine: event.target.value })}>
            {(!teamSeries || !scope.unitTeams.length) && <option value="">{compareTeams ? "Equipes ativas da unidade" : "Todos os registros da unidade"}</option>}
            {scope.unitTeams.map(team => <option key={team.ine} value={team.ine}>{team.name} · {team.ine}</option>)}
          </select></Control>
          <CompetenceSelect value={month} min={firstApsCompetence} max={scope.currentMonth || undefined} disabled={!scope.currentMonth}
            onChange={value => update({ competencia: value, month: "" })} />
          {kind === "personalizados" && <Control label="Fonte do relatório"><select className={selectClass} value={view.source}
            onChange={event => update({ source: event.target.value, groupBy: "" })}><Options options={allowedSources} /></select></Control>}
          {groups && <Control label={byIndicator || kind === "comparativo" ? "Tipo de comparação" : "Agrupamento"}>
            <select className={selectClass} value={view.groupBy} onChange={event => update({ groupBy: event.target.value })}>
              <Options options={groups} />
            </select>
          </Control>}
          {kind === "producao" && <Control label="Faixa etária"><select className={selectClass} value={view.faixaEtaria}
            onChange={event => update({ faixaEtaria: event.target.value })}><Options options={ageGroupOptions} /></select></Control>}
          {byIndicator && <Control label="Indicador Brasil 360"><select className={selectClass} value={view.code}
            onChange={event => update({ code: event.target.value })}><Options options={metricOptions} /></select></Control>}
          {byDiagnosis && <Control label="Classificação clínica"><select className={selectClass} value={view.system}
            onChange={event => update({ system: event.target.value })}><Options options={diagnosisSystems} /></select></Control>}
        </CardContent>
      </Card>
      {kind === "personalizados" && <ReportModels view={view} apply={model =>
        update({ source: model.source, groupBy: model.groupBy, system: model.system, code: model.code })} />}
      {exportError && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{exportError}</p>}
      {queryError && <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-destructive-text">
        <p className="flex items-start gap-1.5"><XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{queryError.message}</p>
        <Button type="button" variant="outline" className="min-h-11 text-foreground sm:min-h-9"
          onClick={() => void (scope.directory.error ? scope.directory.refetch() : reportQuery.refetch())}>Tentar novamente</Button>
      </div>}
      {!allowed && <p role="status" className="flex items-start gap-2 rounded-lg border border-status-warn/60 bg-status-warn/15 px-4 py-3 text-sm text-status-warn-text">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>Esta combinação de relatório não está liberada para o seu perfil. Escolha outra fonte ou outro tipo de comparação.</span></p>}
      {!queryError && (scope.directory.isPending || (allowed && cnes && month && reportQuery.isPending)) &&
        <TableSkeleton rows={6} columns={4} label="Consultando o PEC local…" />}
      {scope.directory.isSuccess && !cnes && <p role="status">O PEC não retornou unidades com equipes ativas.</p>}
      {data && <>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p>Competência <time dateTime={data.scope.month} className="tabular-nums">{formatMonth(data.scope.month)}</time> · {data.scope.unitName} · {data.scope.teamName ?? (compareTeams ? "Equipes ativas da unidade" : "Todos os registros da unidade")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {refreshing && <span role="status" className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-primary">
              <RefreshCw className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> Atualizando…
            </span>}
            <p>Consulta ao PEC local em <time dateTime={data.calculatedAt} className="tabular-nums">{dateFormatter.format(new Date(data.calculatedAt))}</time></p>
          </div>
        </div>
        {collapseUnavailable && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-danger/40 bg-status-danger/10 px-4 py-3 text-sm text-destructive-text">
          <div className="flex min-w-0 items-start gap-2">
            <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{unavailable.length} de {data.sections.length} fontes não responderam. As demais seções abaixo seguem válidas.</p>
              {unavailableReasons.map(reason => <p key={reason} className="break-words">{reason}</p>)}
            </div>
          </div>
          <Button type="button" variant="outline" className="min-h-11 text-foreground sm:min-h-9" disabled={reportQuery.isFetching} onClick={retry}>
            <RefreshCw className={`size-4 ${reportQuery.isFetching ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" /> Tentar novamente
          </Button>
        </div>}
        <div aria-busy={refreshing || undefined}
          className={`grid gap-4 transition-opacity ${refreshing ? "opacity-60" : ""} ${productionTotals ? "sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-1"}`}>
          {data.sections.map(section => <ReportSectionCard key={`${apiParams}/${section.id}`} section={section} onRetry={retry}
            retrying={reportQuery.isFetching} compact={collapseUnavailable && section.status === "API_UNAVAILABLE"} />)}
        </div>
        <details className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          <summary className="cursor-pointer font-semibold text-foreground">Critérios e fontes</summary>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            {data.notes.map(note => <li key={note}>{note}</li>)}
            <li>As datas “na instalação” de cada seção valem para todos os registros da cópia do PEC, não só para a unidade e a equipe escolhidas.</li>
            {data.links.map(link => <li key={link.href}><a href={link.href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{link.label}</a></li>)}
            <li>Origem técnica de cada seção no PEC:
              <ul className="mt-1 list-[circle] space-y-1 pl-5">
                {data.sections.map(section => <li key={section.id}>{section.title}: <span className="break-all">{section.source}</span></li>)}
              </ul>
            </li>
          </ul>
        </details>
      </>}
      </div>
    </div>
  );
}

export function PecReportsPage() {
  const { report } = useParams();
  const { kinds } = useReportAccess();
  // A central abre a Produção; sem acesso a ela, abre o primeiro relatório liberado para o perfil.
  const kind = report ? reportFromPath(report) : kinds.includes("producao") ? "producao" : kinds[0];
  if (!report && !kind) return <Navigate to="/feedback" replace />;
  return kind ? <ReportPage kind={kind} key={kind} /> : (
    <div className="mx-auto max-w-[1450px] space-y-6 px-4 py-6 sm:px-6">
      <ReportNav scope="" />
      <p className="flex items-center gap-2 text-muted-foreground" role="status"><FileText className="size-5" aria-hidden="true" /> Escolha um dos relatórios disponíveis.</p>
    </div>
  );
}
