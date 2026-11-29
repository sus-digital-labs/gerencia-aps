import { AlertTriangle, Building2, CheckCircle2, ChevronLeft, ChevronRight, Clock3, CloudOff, FileQuestion, Info, ListChecks, Users } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { INDICATOR_NAMES, isCarePracticeNominalCode, isIndicatorCode, NOMINAL_METRIC_CODES } from "@shared/aps-indicators";
import { summarizeQuadrimestreForIndicator } from "@shared/aps-quadrimestre";
import { getIndicatorPractices } from "@shared/indicator-practices";
import { canOpenScreen } from "@shared/rbac-access";
import { hasPermission } from "@/lib/access";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { Badge } from "@/components/ui/badge";
import { BandScale } from "@/components/indicators/BandScale";
import { formatCompetence } from "@/components/indicators/competence";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ConceptChip, conceptStatus, PecStatusChip } from "@/components/indicators/StatusChip";
import { NominalTable } from "./nominal";
import { canOpenNominalForResult, nominalUnavailableTitle } from "./nominal-availability";
import { formatPecNumber, formatPecValue, usePecPanel, usePecScope } from "./pec";
import { CardGridSkeleton, TableSkeleton } from "@/components/loading/skeletons";

/** Abaixo deste denominador, uma pessoa a mais ou a menos muda a faixa: o detalhe avisa para ler com cautela. */
const SMALL_DENOMINATOR = 10;

export { canOpenNominalForResult, nominalUnavailableTitle };

type C7PracticeEntry = {
  status: "READY" | "NO_DATA" | "MISSING_REQUIRED_CRITERIA" | "BLOCKED_BY_DATA_CONTRACT";
  localEvidence?: {
    linkedPeople: number;
    peopleWithEvidence: number;
  };
};

export function buildC7CompositionRows(practices: Partial<Record<string, C7PracticeEntry>> | undefined) {
  return getIndicatorPractices("C7").map(def => {
    const entry = practices?.[def.id];
    const linkedPeople = entry?.localEvidence?.linkedPeople ?? 0;
    const peopleWithEvidence = entry?.localEvidence?.peopleWithEvidence ?? 0;
    const coveragePercent = linkedPeople > 0 ? (100 * peopleWithEvidence) / linkedPeople : null;
    const weightedPoints = entry?.status === "READY" && linkedPeople > 0
      ? (def.weight * peopleWithEvidence) / linkedPeople
      : null;
    return {
      id: def.id,
      shortLabel: def.shortLabel,
      label: def.label,
      weight: def.weight,
      status: entry?.status ?? "NO_DATA",
      linkedPeople,
      peopleWithEvidence,
      coveragePercent,
      weightedPoints,
    };
  });
}

export function PecIndicatorPage() {
  const { code: paramCode } = useParams();
  const [search] = useSearchParams();
  const code = paramCode ?? search.get("code") ?? "";
  const [tab, setTab] = useState<{ code: string; value: string } | null>(null);
  const [periodMode, setPeriodMode] = useState<"month" | "quadrimestre">("month");
  const [selectedPractice, setSelectedPractice] = useState({ code, practice: "", seq: 0 });
  const { user } = useAuth();
  const canNominal = hasPermission(user, "page:lista-nominal");
  const individualHref = "/vinculo-acompanhamento/cadastro-individual";
  const canIndividual = canOpenScreen(user, individualHref);
  const scope = usePecScope();
  const panel = usePecPanel(scope.team, scope.month);
  const metric = panel.data?.indicators.find(item => item.code === code);
  const result = metric?.history.find(item => item.referenceMonth === scope.month);
  const nominalCode = canOpenNominalForResult(code, result, scope.month, scope.currentMonth)
    ? NOMINAL_METRIC_CODES.find(item => item === code) : undefined;
  const category = code.startsWith("CVAT") ? "CVAT" : code.startsWith("B") ? "eSB" : code.startsWith("M") ? "eMulti" : "eSF / eAP";
  const error = scope.directory.error ?? panel.error;
  const ready = result?.status === "READY" ? result : undefined;
  const name = isIndicatorCode(code) ? INDICATOR_NAMES[code] : "Indicador indisponível";
  const nominalOpen = canNominal && scope.nominalAllowed && Boolean(nominalCode);
  const pending = ready?.unit === "percent" ? Math.max(0, ready.denominator - ready.numerator) : null;
  // Navegação entre os indicadores que se aplicam à equipe, na ordem do painel.
  const codes = panel.data?.indicators.map(item => item.code) ?? [];
  const position = codes.indexOf(code as (typeof codes)[number]);
  const neighbour = (offset: number) => {
    const next = position < 0 ? undefined : codes[position + offset];
    return next && canOpenScreen(user, `/indicador/${next}`) ? next : undefined;
  };
  const previous = neighbour(-1);
  const following = neighbour(1);
  const requestedTab = search.get("tab") === "nominal" ? "nominal" : "overview";
  const tabValue = tab && tab.code === code ? tab.value : requestedTab;
  const quarterSummary = metric ? summarizeQuadrimestreForIndicator(code, metric.history, scope.month, scope.currentMonth) : null;
  const activePractice = selectedPractice.code === code ? selectedPractice.practice : "";
  const practiceSeq = selectedPractice.code === code ? selectedPractice.seq : 0;
  const c7Practices = code === "C7" && result && "practices" in result ? result.practices : undefined;
  const c7Rows = c7Practices ? buildC7CompositionRows(c7Practices) : [];
  const nominalPending = scope.directory.isPending || (Boolean(scope.team) && panel.isPending);
  return (
    <div className="min-h-screen">
      <PageHeader title={`Detalhe do Indicador ${code}`} subtitle={name} back={{ to: `/?${scope.linkParams}`, label: "Voltar ao painel" }}
        onRefresh={() => void panel.refetch()} refreshing={panel.isFetching} refreshDisabled={!scope.team}
        actions={(previous || following) && <nav aria-label="Outros indicadores" className="flex items-center gap-2">
          {previous && <Button variant="outline" size="sm" className="max-sm:min-h-11" asChild>
            <Link to={`/indicador/${previous}?${scope.linkParams}`} aria-label={`Indicador anterior: ${previous}`}><ChevronLeft className="size-4" aria-hidden="true" />{previous}</Link>
          </Button>}
          {following && <Button variant="outline" size="sm" className="max-sm:min-h-11" asChild>
            <Link to={`/indicador/${following}?${scope.linkParams}`} aria-label={`Próximo indicador: ${following}`}>{following}<ChevronRight className="size-4" aria-hidden="true" /></Link>
          </Button>}
        </nav>} />
      <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <GlobalFilters {...{
          filters: scope.filters, onFilterChange: scope.update, units: scope.units,
          teams: scope.unitTeams.map(team => ({ id: team.ine, name: team.name })),
          onReset: scope.reset, pecScope: true, maxCompetence: scope.currentMonth,
        }} />
        {error && <PecErrorNotice error={error} failedAt={panel.error ? panel.errorUpdatedAt : scope.directory.errorUpdatedAt}
          onRetry={() => void (scope.directory.error ? scope.directory.refetch() : panel.refetch())} retrying={scope.directory.isFetching || panel.isFetching} />}
        {!error && (scope.directory.isPending || (scope.team && panel.isPending)) && <CardGridSkeleton count={2} label="Consultando o PEC local…" className="grid-cols-1 lg:grid-cols-2 xl:grid-cols-2" />}
        {panel.data && !metric && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">O indicador não se aplica a esta equipe.</p>}
        {metric && (
          <Tabs value={tabValue} onValueChange={value => setTab({ code, value })} className="space-y-4">
            <TabsList className="h-auto flex-wrap justify-start border bg-card">
              <TabsTrigger value="overview" className="gap-1.5 max-sm:min-h-11"><Building2 className="size-4" aria-hidden="true" /> Visão Geral</TabsTrigger>
              <TabsTrigger value="nominal" className="gap-1.5 max-sm:min-h-11"><Users className="size-4" aria-hidden="true" /> Lista nominal</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <Card className="min-w-0 shadow-none" data-indicator-code={code} data-pec-status={result?.status}>
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="border-transparent bg-secondary text-secondary-foreground shadow-none hover:bg-secondary">{category}</Badge>
                      <PecStatusChip result={result} />
                      {ready && conceptStatus(ready.concept) && <ConceptChip concept={ready.concept} />}
                    </div>
                    <div role="group" aria-label="Visão temporal do indicador" className="inline-flex rounded-lg border bg-muted p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setPeriodMode("month")}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${periodMode === "month" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                      >
                        Mês
                      </button>
                      <button
                        type="button"
                        onClick={() => setPeriodMode("quadrimestre")}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${periodMode === "quadrimestre" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                      >
                        Quadrimestre
                      </button>
                    </div>
                  </div>
                  <CardTitle className="tabular-nums">
                    <span className="sr-only">Resultado em {formatCompetence(scope.month)}: </span>
                    <span className="text-3xl font-bold leading-tight text-foreground">{ready ? formatPecValue(ready) : "—"}</span>
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">Competência {formatCompetence(scope.month)} · {scope.team?.name}</p>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  {code === "C1" && (
                    <p role="note" className="flex items-start gap-2 rounded-lg border bg-muted/60 p-3 text-xs text-muted-foreground">
                      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                      <span>C1 mede a proporção entre demanda programada e demanda espontânea sobre atendimentos realizados (faixa ótima de 50% a 70%). Não constitui fila individual de busca ativa por cidadão pendente.</span>
                    </p>
                  )}
                  {periodMode === "quadrimestre" && quarterSummary && (
                    <div className="space-y-3 rounded-xl border bg-muted/50 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{quarterSummary.quarter.label}</span>
                        <Badge variant={quarterSummary.status === "READY" ? "ok" : "warn"}>
                          {quarterSummary.status === "READY" ? "Consolidado" : quarterSummary.status === "INCOMPLETE_QUARTER" ? "Em curso" : "Indisponível"}
                        </Badge>
                      </div>
                      {quarterSummary.status === "READY" ? (
                        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="rounded-lg bg-card p-2.5">
                            <dt className="text-xs text-muted-foreground">Resultado quadrimestral</dt>
                            <dd className="mt-0.5 text-lg font-bold tabular-nums">{formatPecNumber.format(quarterSummary.value)}{quarterSummary.unit === "percent" ? "%" : ""}</dd>
                          </div>
                          <div className="rounded-lg bg-card p-2.5">
                            <dt className="text-xs text-muted-foreground">Numerador</dt>
                            <dd className="mt-0.5 text-lg font-bold tabular-nums">{formatPecNumber.format(quarterSummary.numerator)}</dd>
                          </div>
                          <div className="rounded-lg bg-card p-2.5">
                            <dt className="text-xs text-muted-foreground">Denominador</dt>
                            <dd className="mt-0.5 text-lg font-bold tabular-nums">{formatPecNumber.format(quarterSummary.denominator)}</dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="text-xs text-status-warn-text">{quarterSummary.reason}</p>
                      )}
                      <p className="text-xs text-muted-foreground">{quarterSummary.methodNote}</p>
                    </div>
                  )}
                  {periodMode === "month" && (ready ? <>
                    {conceptStatus(ready.concept) && <BandScale concept={ready.concept} />}
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg bg-muted p-3">
                        <dt className="text-xs font-semibold text-muted-foreground">Numerador</dt>
                        <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">{formatPecNumber.format(ready.numerator)}</dd>
                        <dd className="text-xs text-muted-foreground">{ready.unit === "per_person" ? "Registros que entram na regra do indicador." : "Atendem ao critério do indicador na competência."}</dd>
                      </div>
                      <div className="rounded-lg bg-muted p-3">
                        <dt className="text-xs font-semibold text-muted-foreground">Denominador</dt>
                        <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">{formatPecNumber.format(ready.denominator)}</dd>
                        <dd className="text-xs text-muted-foreground">{ready.unit === "per_person" ? "Pessoas elegíveis no recorte da equipe." : "Elegíveis no recorte da equipe e da competência."}</dd>
                      </div>
                    </dl>
                    {ready.denominator > 0 && ready.denominator < SMALL_DENOMINATOR && <p className="flex items-start gap-2 rounded-lg border border-status-warn/70 bg-status-warn/15 p-3 text-status-warn-text">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>Denominador pequeno ({formatPecNumber.format(ready.denominator)}): uma pessoa muda muito o resultado. Leia a classificação com cautela.</span>
                    </p>}
                    {ready.limitation && <p className="text-xs text-muted-foreground">{ready.limitation}</p>}
                  </> : result && result.status !== "READY" && <p className="text-muted-foreground">{result.reason}</p>)}
                  {nominalOpen && <Button type="button" className="w-full max-sm:min-h-11 sm:w-auto" onClick={() => setTab({ code, value: "nominal" })}>
                    <ListChecks className="size-4" aria-hidden="true" />
                    {isCarePracticeNominalCode(code)
                      ? "Abrir lista nominal com boas práticas"
                      : pending
                        ? `Ver ${formatPecNumber.format(pending)} ${pending === 1 ? "pendente" : "pendentes"} na lista nominal`
                        : "Abrir lista nominal"}
                  </Button>}
                </CardContent>
              </Card>
              <Card className="min-w-0 shadow-none">
                <CardHeader><CardTitle>Evolução Histórica</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <dl>{metric.history.map(month => (
                    <div key={month.referenceMonth} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-2">
                      <dt className="tabular-nums">{formatCompetence(month.referenceMonth)}</dt>
                      <dd className="flex flex-wrap items-center justify-end gap-2 text-right tabular-nums">
                        {month.status === "READY"
                          ? <><span className="font-semibold text-foreground">{formatPecValue(month)}</span>{conceptStatus(month.concept) && <ConceptChip concept={month.concept} />}</>
                          : <PecStatusChip result={month} />}
                      </dd>
                    </div>
                  ))}</dl>
                  {result?.evidence && <dl>
                    {result.evidence.map(entry => (
                      <div key={entry.label} className="flex justify-between gap-4 py-1">
                        <dt>{entry.label}</dt><dd className="text-right tabular-nums">{formatPecNumber.format(entry.value)}</dd>
                      </div>
                    ))}
                  </dl>}
                  {metric.rule && <a className="inline-flex min-h-6 items-center text-primary underline underline-offset-4 max-sm:min-h-11" href={metric.rule.url} target="_blank" rel="noreferrer">Nota metodológica (pontos de corte das faixas)</a>}
                </CardContent>
              </Card>
              {code === "C7" && c7Rows.length > 0 && (
                <Card className="min-w-0 shadow-none lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Composição ponderada por prática (C7)</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <Table scrollLabel="Composição ponderada das práticas A a D de C7">
                      <TableHeader>
                        <TableRow className="bg-muted/80">
                          <TableHead>Prática</TableHead>
                          <TableHead className="text-right">Peso</TableHead>
                          <TableHead className="text-right">Com evidência / Elegíveis</TableHead>
                          <TableHead className="text-right">Cobertura</TableHead>
                          <TableHead className="text-right">Pontos na fórmula</TableHead>
                          <TableHead>Situação</TableHead>
                          {nominalOpen && <TableHead className="text-right">Lista nominal</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {c7Rows.map(row => {
                          const StatusIcon = row.status === "READY"
                            ? CheckCircle2
                            : row.status === "NO_DATA"
                              ? FileQuestion
                              : Clock3;
                          const statusTone = row.status === "READY"
                            ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
                            : row.status === "NO_DATA"
                              ? "border-border bg-muted text-muted-foreground"
                              : "border-status-warn/70 bg-status-warn/15 text-status-warn-text";
                          const statusLabel = row.status === "READY"
                            ? "Apurada"
                            : row.status === "NO_DATA"
                              ? "Sem dados"
                              : row.status === "BLOCKED_BY_DATA_CONTRACT"
                                ? "Fonte pendente"
                                : "Critério pendente";
                          return (
                            <TableRow key={row.id}>
                              <TableCell className="whitespace-normal">
                                <span className="font-semibold text-foreground">{row.id} · {row.shortLabel}</span>
                                <span className="block text-xs text-muted-foreground">{row.label}</span>
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{formatPecNumber.format(row.weight)}%</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {row.linkedPeople > 0
                                  ? `${formatPecNumber.format(row.peopleWithEvidence)} / ${formatPecNumber.format(row.linkedPeople)}`
                                  : "—"}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {row.coveragePercent !== null ? `${formatPecNumber.format(row.coveragePercent)}%` : "—"}
                              </TableCell>
                              <TableCell className="text-right font-semibold tabular-nums">
                                {row.weightedPoints !== null ? `${formatPecNumber.format(row.weightedPoints)} / ${formatPecNumber.format(row.weight)}` : "—"}
                              </TableCell>
                              <TableCell>
                                <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusTone}`}>
                                  <StatusIcon className="size-3.5 shrink-0" aria-hidden="true" />
                                  {statusLabel}
                                </span>
                              </TableCell>
                              {nominalOpen && (
                                <TableCell className="text-right">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="text-primary max-sm:min-h-11"
                                    onClick={() => {
                                      setSelectedPractice(prev => ({ code, practice: row.id, seq: prev.seq + 1 }));
                                      setTab({ code, value: "nominal" });
                                    }}
                                  >
                                    Ver na lista
                                  </Button>
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                    <p className="text-xs text-muted-foreground">
                      Fórmula oficial C7: (A × 20) + (B × 30) + (C × 30) + (D × 20), cada prática sobre seu próprio denominador (não é média simples da lista nominal).
                    </p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
            <TabsContent value="nominal">
              {!canNominal || !scope.nominalAllowed
                ? <Card className="shadow-none">
                    <CardContent className="pt-6"><p role="status">{canNominal ? "A lista nominal desta unidade não está liberada no seu vínculo do PEC." : "A lista nominal não está liberada para o seu perfil."}</p></CardContent>
                  </Card>
                : nominalPending
                ? <TableSkeleton rows={6} columns={6} label="Verificando disponibilidade da lista nominal…" />
                : scope.team && nominalCode
                ? <NominalTable key={`${scope.team.cnes}/${scope.team.ine}/${scope.month}/${nominalCode}`}
                    team={scope.team} month={scope.month} code={nominalCode} initialPractice={activePractice}
                    practiceSelectionVersion={practiceSeq}
                    summary={ready ? { numerator: ready.numerator, denominator: ready.denominator, value: ready.value } : undefined} />
                : <Card className="shadow-none">
                    <CardContent className="space-y-3 pt-6">
                      {result && result.status !== "READY" ? (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <PecStatusChip result={result} />
                          </div>
                          <h3 className="text-base font-semibold text-foreground">{nominalUnavailableTitle(result.status)}</h3>
                          <p className="text-sm text-muted-foreground">{result.reason}</p>
                          {result.status === "API_UNAVAILABLE" && (
                            <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" onClick={() => void panel.refetch()}>
                              <CloudOff className="size-4" aria-hidden="true" /> Tentar novamente
                            </Button>
                          )}
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {scope.month >= scope.currentMonth
                            ? "A lista nominal exige competência encerrada."
                            : "O recorte não tem contribuições nominais disponíveis."}
                        </p>
                      )}
                      {canIndividual && <Link to={`${individualHref}?${scope.linkParams}`} className="inline-block text-sm text-primary underline underline-offset-4">Abrir cadastro individual da equipe</Link>}
                    </CardContent>
                  </Card>}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
