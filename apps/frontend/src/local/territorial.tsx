import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { APS_INDICATOR_GROUPS, CVAT_NOMINAL_CODES, INDICATOR_NAMES } from "@shared/aps-indicators";
import { canOpenScreen } from "@shared/rbac-access";
import { hasPermission } from "@/lib/access";
import type { loadCvatPublic } from "../../../backend/local/analytics/cvat-public";
import type { ReportData } from "../../../backend/local/reports-data";
import { useAuth } from "@/_core/hooks/useAuth";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { IndicatorGrid } from "@/components/indicators/IndicatorGrid";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ScrollCue } from "@/components/indicators/ScrollCue";
import { ConceptChip, conceptStatus, PecStatusChip } from "@/components/indicators/StatusChip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NominalTable } from "./nominal";
import { formatPecNumber, formatPecValue, pecJson, usePecPanel, usePecScope } from "./pec";
import { CardGridSkeleton, TableSkeleton } from "@/components/loading/skeletons";

type PublicCvat = Awaited<ReturnType<typeof loadCvatPublic>>;
type LocalCode = (typeof CVAT_NOMINAL_CODES)[number];
type Filter = "counted" | "pending" | "all";
const primaryTypes = ["70", "76"];
const dimensionNames = { final: "Classificação final", cadastro: "Cadastro", acompanhamento: "Acompanhamento" };
const publicReportUrl = "https://siaps.saude.gov.br/publico/painel-avaliacao-quadrimestre";
const siapsManualUrl = "https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/transferencia-arquivos/";

function quarterTitle(quarter: string) {
  const [year, q] = quarter.split("Q");
  return `${q}º quadrimestre de ${year}`;
}

function PublicDistribution({ publication }: { publication: PublicCvat }) {
  return (
    <Card>
      <CardHeader><CardTitle>Classificação pública do município</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{quarterTitle(publication.quarter)} · {publication.teamType} · equipes por classificação</p>
        {publication.rows.length > 0 ? (
          <ScrollCue><Table>
            <TableHeader><TableRow>
              <TableHead>Resultado do Siaps</TableHead><TableHead className="text-right">Regular</TableHead><TableHead className="text-right">Suficiente</TableHead>
              <TableHead className="text-right">Bom</TableHead><TableHead className="text-right">Ótimo</TableHead>
            </TableRow></TableHeader>
            <TableBody>{publication.rows.map(row => (
              <TableRow key={row.dimension}>
                <TableCell>{dimensionNames[row.dimension]}</TableCell>
                {[row.regular, row.suficiente, row.bom, row.ótimo].map((value, index) => (
                  <TableCell key={index} className="text-right tabular-nums">{value === null ? "—" : formatPecNumber.format(value)}</TableCell>
                ))}
              </TableRow>
            ))}</TableBody>
          </Table></ScrollCue>
        ) : <p role="status" className="text-sm text-muted-foreground">Nenhuma distribuição municipal importada para este quadrimestre e modalidade.</p>}
        <a className="inline-flex items-center gap-2 text-sm font-medium text-primary underline underline-offset-4" href={publication.source} target="_blank" rel="noreferrer">
          Consultar publicação do Siaps <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      </CardContent>
    </Card>
  );
}

type ImportFormat = "siaps" | "complements" | "quality-results";

function TerritorialImports() {
  const client = useQueryClient();
  const upload = useMutation({
    mutationFn: async ({ file, format }: { file: File; format: ImportFormat }) => {
      if (!file.size || file.size > 512 * 1024) throw new Error("Selecione um arquivo com até 512 KiB.");
      const response = await fetch(`/api/local/territorial/${format}`, {
        method: "POST", body: file, headers: { "Content-Type": format === "siaps" ? "text/csv" : "application/json" },
      });
      if (response.status === 401) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        throw new Error("Sua sessão expirou.");
      }
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "O arquivo não pôde ser importado.");
      return result as { imported: number; total: number };
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["pec-territorial-siaps"] }),
        client.invalidateQueries({ queryKey: ["pec-brasil-360"] }),
        client.invalidateQueries({ queryKey: ["pec-indicator-divergences"] }),
      ]);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>, format: ImportFormat) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("report");
    if (!(file instanceof File)) return;
    upload.mutate({ file, format }, { onSuccess: () => form.reset() });
  }

  return (
    <Card>
      <CardHeader><CardTitle>Importar fontes do CVAT e da Qualidade</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <form className="space-y-2" onSubmit={event => submit(event, "siaps")}>
            <Label htmlFor="public-cvat-csv">Distribuição municipal do Siaps</Label>
            <Input id="public-cvat-csv" name="report" type="file" accept=".csv,text/csv" required />
            <Button type="submit" variant="outline" disabled={upload.isPending}>Importar CSV público</Button>
          </form>
          <form className="space-y-2" onSubmit={event => submit(event, "complements")}>
            <Label htmlFor="cvat-complements-json">Complementos agregados por equipe</Label>
            <Input id="cvat-complements-json" name="report" type="file" accept=".json,application/json" required />
            <Button type="submit" variant="outline" disabled={upload.isPending}>Importar complementos JSON</Button>
          </form>
          <form className="space-y-2" onSubmit={event => submit(event, "quality-results")}>
            <Label htmlFor="siaps-quality-results-json">Resultados de Saúde Bucal do Siaps</Label>
            <Input id="siaps-quality-results-json" name="report" type="file" accept=".json,application/json" required />
            <Button type="submit" variant="outline" disabled={upload.isPending}>Importar resultados Siaps JSON</Button>
          </form>
        </div>
        {upload.isPending && <p role="status">Validando e atualizando os resultados…</p>}
        {upload.isError && <PecErrorNotice error={upload.error} title="O arquivo não foi importado." />}
        {upload.isSuccess && <p role="status">Registros importados {formatPecNumber.format(upload.data.imported)}.</p>}
        <p className="text-sm text-muted-foreground">Use dados agregados no formato de complementos, com a mesma equipe e competência da consulta.</p>
        <div className="flex flex-wrap gap-4 text-sm text-primary underline underline-offset-4">
          <a href={publicReportUrl} target="_blank" rel="noreferrer">Relatório público do Siaps</a>
          <a href={siapsManualUrl} target="_blank" rel="noreferrer">Transferência de arquivos do Siaps</a>
        </div>
      </CardContent>
    </Card>
  );
}

export function FeedbackImportPage() {
  const { user } = useAuth();
  return <section className="mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-8">
    <Link className="text-sm font-medium text-primary underline underline-offset-4" to="/feedback/administracao">Voltar à Administração</Link>
    <h1 className="text-2xl font-bold">Importar dados</h1>
    {user?.role==="admin" ? <TerritorialImports /> : <p role="status">A importação exige acesso de superadmin.</p>}
  </section>;
}

function TeamResults({scope}: {scope:ReturnType<typeof usePecScope>}) {
  const [metric,setMetric]=useState<(typeof APS_INDICATOR_GROUPS.territorial.codes)[number]>("CVAT6");
  const {team,month}=scope;
  const query=useQuery({
    queryKey:["pec-territorial-team-comparison",team?.cnes,month,metric],
    enabled:Boolean(team && month),retry:false,
    queryFn:({signal})=>pecJson<ReportData>("reports/comparativo",new URLSearchParams({
      cnes:team!.cnes,month,groupBy:"equipes",code:metric,
    }),signal),
  });
  const primary=new Set(scope.unitTeams.map(item=>item.ine));
  const rows=query.data?.sections[0]?.rows.filter(row=>primary.has(String(row.ine)));
  return <Card className="shadow-none"><CardContent className="space-y-3 p-4">
    <div className="grid max-w-xl gap-1">
      <Label htmlFor="territorial-team-results-indicator">Indicador</Label>
      <Select value={metric} onValueChange={value=>{
        const selection=APS_INDICATOR_GROUPS.territorial.codes.find(item=>item===value);
        if(selection) setMetric(selection);
      }}>
        <SelectTrigger id="territorial-team-results-indicator" className="w-full min-w-0 max-sm:min-h-11 [&>span]:min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
        <SelectContent>{APS_INDICATOR_GROUPS.territorial.codes.map(item=><SelectItem key={item} value={item}>{item} · {INDICATOR_NAMES[item]}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {query.isPending && <TableSkeleton rows={3} columns={5} label="Consultando equipes da unidade…" />}
    {query.error && <PecErrorNotice error={query.error} failedAt={query.errorUpdatedAt} onRetry={()=>void query.refetch()} retrying={query.isFetching} />}
    {rows && <ScrollCue><Table aria-label="Resultado por equipe">
      <TableHeader><TableRow>
        <TableHead>INE</TableHead><TableHead>Equipe</TableHead><TableHead className="text-right">Resultado</TableHead><TableHead>Classificação</TableHead><TableHead>Situação</TableHead>
      </TableRow></TableHeader>
      <TableBody>{rows.map(row=><TableRow key={String(row.ine)}>
        <TableCell className="tabular-nums">{row.ine}</TableCell><TableCell className="min-w-40">{row.team}</TableCell>
        <TableCell className="whitespace-nowrap text-right tabular-nums">{typeof row.value==="number" ? `${formatPecNumber.format(row.value)} ${row.unit ?? ""}` : "—"}</TableCell>
        <TableCell><ConceptChip concept={row.concept == null ? null : String(row.concept)} /></TableCell><TableCell>{row.assessment}</TableCell>
      </TableRow>)}</TableBody>
    </Table></ScrollCue>}
  </CardContent></Card>;
}

export function PecTerritorialPage({feedback=false}: {feedback?:boolean}) {
  const scope = usePecScope(true, primaryTypes);
  const { user } = useAuth();
  const codes = APS_INDICATOR_GROUPS.territorial.codes;
  const panel = usePecPanel(scope.team, scope.month, codes);
  const [code, setCode] = useState<LocalCode>("CVAT4");
  const [contribution, setContribution] = useState<Filter>("pending");
  const { team, month } = scope;
  const publication = useQuery({
    queryKey: ["pec-territorial-siaps", team?.cnes, team?.ine, month],
    queryFn: ({ signal }) => pecJson<PublicCvat>("territorial/siaps", new URLSearchParams({
      cnes: team!.cnes, ine: team!.ine, month,
    }), signal),
    enabled: Boolean(team && month), retry: false, staleTime: 60_000,
  });
  const error = scope.directory.error ?? panel.error;
  const selected = panel.data?.indicators.find(item => item.code === code)?.history.find(item => item.referenceMonth === month);
  const metrics=panel.data?.indicators.map(item=>({code:item.code,result:item.history.find(row=>row.referenceMonth===month)})) ?? [];
  const score=metrics.find(item=>item.code==="CVAT6")?.result;
  const cvat1Result = metrics.find(item => item.code === "CVAT1")?.result;
  const cvat2Result = metrics.find(item => item.code === "CVAT2")?.result;
  const cvat3Result = metrics.find(item => item.code === "CVAT3")?.result;
  const cvat4Result = metrics.find(item => item.code === "CVAT4")?.result;
  // Perfil RBAC e recurso nominal do PEC na unidade escolhida: sem os dois, o servidor recusa a lista.
  const canNominal = hasPermission(user, "page:lista-nominal") && scope.nominalAllowed;
  const canOpen = (href: string) => canOpenScreen(user, href);

  return (
    <div className="min-h-screen">
      <PageHeader icon={MapPin} title={feedback ? "Resultado Vínculo e Acompanhamento" : "Vínculos e Acompanhamento Territorial"}
        back={feedback ? { to: "/feedback/vinculo-acompanhamento", label: "Voltar ao módulo" } : undefined}
        onRefresh={() => void Promise.all([panel.refetch(), publication.refetch()])} refreshing={panel.isFetching || publication.isFetching} refreshDisabled={!team} />
      <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-primary underline underline-offset-4 empty:hidden">
          {canOpen("/vinculo-acompanhamento/acompanhamento") && <Link to={`/vinculo-acompanhamento/acompanhamento?${scope.linkParams}`}>Abrir Acompanhamento por cidadão</Link>}
          {user?.role==="admin" && <Link to="/administracao/importar-dados">Importar dados</Link>}
        </div>
        <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
          teams={scope.unitTeams.map(item => ({ id: item.ine, name: item.name }))} onReset={scope.reset}
          pecScope maxCompetence={scope.currentMonth} />
        {error && <PecErrorNotice error={error} failedAt={panel.error ? panel.errorUpdatedAt : scope.directory.errorUpdatedAt}
          onRetry={() => void (scope.directory.error ? scope.directory.refetch() : panel.refetch())} retrying={scope.directory.isFetching || panel.isFetching} />}
        {!error && !scope.directory.isPending && !team && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nenhuma eSF ou eAP ativa disponível no PEC.</p>}
        <Tabs defaultValue="dashboard" className="space-y-4">
          <TabsList aria-label="Resultado Vínculo e Acompanhamento" className="h-auto flex-wrap justify-start border bg-card">
            <TabsTrigger value="dashboard" className="max-sm:min-h-11">Painel</TabsTrigger><TabsTrigger value="score" className="max-sm:min-h-11">Escore</TabsTrigger>
            <TabsTrigger value="percent" className="max-sm:min-h-11">Percentual</TabsTrigger><TabsTrigger value="teams" className="max-sm:min-h-11">Equipes</TabsTrigger>
          </TabsList>
          <TabsContent value="dashboard" className="space-y-4">
          {/* Esqueleto no lugar e na grade dos cartões (IndicatorGrid): a chegada dos dados não empurra as abas. */}
          {!error && (scope.directory.isPending || (team && panel.isPending)) && <CardGridSkeleton count={6} label="Consultando vínculos e contatos do PEC local…" className="sm:grid-cols-1 md:grid-cols-2" />}
          {panel.data && <IndicatorGrid onRetry={() => void panel.refetch()} retrying={panel.isFetching} failedAt={panel.dataUpdatedAt || undefined}
            linkFor={code => canOpen(`/indicador/${code}`) ? `/indicador/${code}?${scope.linkParams}` : null}
            items={panel.data.indicators.map(metric => ({ code: metric.code, name: INDICATOR_NAMES[metric.code], category: "CVAT",
              result: metric.history.find(item => item.referenceMonth === month) }))} />}
          {(cvat3Result?.status === "READY" || cvat4Result?.status === "READY" || score) && (
            <Card className="shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Dimensões do Vínculo e Consolidação SIAPS (NT 30/2025)</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-lg bg-muted/60 px-3 py-2">
                  <p className="text-xs font-semibold text-muted-foreground">Dimensão Cadastro (PEC local · CVAT3)</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                    {cvat3Result?.status === "READY" ? `${formatPecNumber.format(cvat3Result.value)}%` : "—"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    CI e CDT atualizados ≤ 24m
                    {cvat1Result?.status === "READY" && cvat2Result?.status === "READY"
                      ? ` · CI ${formatPecNumber.format(cvat1Result.value)}% · CDT ${formatPecNumber.format(cvat2Result.value)}%`
                      : ""}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/60 px-3 py-2">
                  <p className="text-xs font-semibold text-muted-foreground">Dimensão Acompanhamento (PEC local · CVAT4)</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                    {cvat4Result?.status === "READY" ? `${formatPecNumber.format(cvat4Result.value)}%` : "—"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    ≥ 2 contatos nos últimos 12m (≥ 1 assistencial)
                  </p>
                </div>
                <div className="rounded-lg border border-primary/25 bg-accent/50 px-3 py-2">
                  <p className="text-xs font-semibold text-muted-foreground">Escore consolidado (NT 30/2025 · CVAT6)</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-primary">
                    {score?.status === "READY" ? formatPecValue(score) : "Pendente de complementos"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {score?.status === "READY"
                      ? (score.evidence?.map(e => `${e.label}: ${formatPecNumber.format(e.value)}`).join(" · ") || "Consolidado na competência.")
                      : "Requer quadrimestre fechado + IBGE/SCNES, PBF/BPC e avaliações do Meu SUS Digital."}
                    {score?.status !== "READY" && user?.role === "admin" && (
                      <> <Link to="/administracao/importar-dados" className="font-medium text-primary underline underline-offset-4">Importar dados</Link></>
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        {team && !canNominal && <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          A lista nominal não está liberada para o seu perfil.</p>}
        {team && canNominal && <Card className="shadow-none">
          <CardHeader><CardTitle>Acompanhamento nominal</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]">
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="territorial-nominal-criterion">Critério</Label>
              <Select value={code} onValueChange={value => { const next = CVAT_NOMINAL_CODES.find(item => item === value); if (next) setCode(next); }}>
                <SelectTrigger id="territorial-nominal-criterion" className="w-full min-w-0 max-sm:min-h-11 [&>span]:min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent>{CVAT_NOMINAL_CODES.map(item => <SelectItem key={item} value={item}>{item} · {INDICATOR_NAMES[item]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="territorial-nominal-status">Situação</Label>
              <Select value={contribution} onValueChange={value => { if (value === "pending" || value === "counted" || value === "all") setContribution(value); }}>
                <SelectTrigger id="territorial-nominal-status" className="w-full min-w-0 max-sm:min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pendentes</SelectItem>
                  <SelectItem value="counted">Critério atendido</SelectItem>
                  <SelectItem value="all">Todos</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {selected?.status === "READY" && (
              <span className="rounded-md bg-muted px-2.5 py-2 text-xs font-medium text-foreground tabular-nums">
                Atendidos: {formatPecNumber.format(selected.numerator)} / {formatPecNumber.format(selected.denominator)}
                {selected.unit === "percent" ? ` (${formatPecNumber.format(selected.value)}%)` : ""}
              </span>
            )}
            {canOpen("/vinculo-acompanhamento/cadastro-individual") && <Button asChild variant="ghost" size="sm" className="justify-self-start max-sm:min-h-11"><Link to={`/vinculo-acompanhamento/cadastro-individual?${scope.linkParams}`}>Cadastro individual</Link></Button>}
          </CardContent>
        </Card>}
        {team && canNominal && selected?.status === "READY" && <NominalTable key={`${scope.linkParams}/${code}/${contribution}`}
          team={team} month={month} code={code} contribution={contribution === "all" ? undefined : contribution}
          summary={selected.unit === "percent" ? { numerator: selected.numerator, denominator: selected.denominator, value: selected.value } : { numerator: selected.numerator, denominator: selected.denominator }} />}
        {canNominal && selected && selected.status !== "READY" && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{selected.reason}</p>}
        {publication.error && <PecErrorNotice error={publication.error} title="Classificação pública do município indisponível."
          failedAt={publication.errorUpdatedAt} staleData={Boolean(publication.data)} onRetry={() => void publication.refetch()} retrying={publication.isFetching} />}
        {publication.data && <PublicDistribution publication={publication.data} />}
          </TabsContent>
          <TabsContent value="score">
            <Card className="shadow-none"><CardHeader><CardTitle>Escore consolidado</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {score?.status==="READY" ? <>
                  <p className="flex flex-wrap items-center gap-2 text-xl font-semibold tabular-nums">{formatPecValue(score)}{conceptStatus(score.concept) ? <ConceptChip concept={score.concept} /> : score.concept && <span>· {score.concept}</span>}</p>
                  {score.evidence?.length ? <dl className="grid grid-cols-[1fr_auto] gap-3">
                    {score.evidence.map(item=><div key={item.label} className="contents">
                      <dt>{item.label}</dt><dd className="text-right tabular-nums">{formatPecNumber.format(item.value)}</dd>
                    </div>)}
                  </dl> : null}
                  {score.limitation && <p className="text-sm text-muted-foreground">{score.limitation}</p>}
                </> : <p role="status" className="text-sm text-muted-foreground">{score?.reason ?? "Escore indisponível para o recorte."}</p>}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="percent"><Card className="overflow-hidden shadow-none"><ScrollCue><Table aria-label="Percentuais de vínculo e acompanhamento">
            <TableHeader><TableRow>
              <TableHead>Critério</TableHead><TableHead className="text-right">Numerador</TableHead><TableHead className="text-right">Denominador</TableHead>
              <TableHead className="text-right">Percentual</TableHead><TableHead>Situação</TableHead>
            </TableRow></TableHeader>
            <TableBody>{metrics.filter(item=>CVAT_NOMINAL_CODES.some(code=>item.code===code)).map(({code,result})=>{
              const ready=result?.status==="READY" && result.unit==="percent" ? result : undefined;
              return <TableRow key={code}>
                <TableCell className="min-w-48">{INDICATOR_NAMES[code]}</TableCell>
                <TableCell className="text-right tabular-nums">{ready ? formatPecNumber.format(ready.numerator) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{ready ? formatPecNumber.format(ready.denominator) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{ready ? formatPecValue(ready) : "—"}</TableCell>
                <TableCell><PecStatusChip result={result} emptyLabel="Indisponível" /></TableCell>
              </TableRow>;
            })}</TableBody>
          </Table></ScrollCue></Card></TabsContent>
          <TabsContent value="teams">{team && <TeamResults scope={scope} />}</TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
