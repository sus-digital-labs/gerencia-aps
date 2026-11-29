import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, ArrowRight, Building2, Database, FileDown, Home, Shield, Syringe, Target, TrendingUp, Trophy, Users, type LucideIcon } from "lucide-react";
import { APS_INDICATOR_GROUPS, INDICATOR_NAMES, OPERATIONAL_METRIC_CODES } from "@shared/aps-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { IndicatorGrid } from "@/components/indicators/IndicatorGrid";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import StatsCard from "@/components/dashboard/StatsCard";
import { pecJson, usePecPanel, usePecScope } from "@/local/pec";
import { useAuth } from "@/_core/hooks/useAuth";
import { canOpenScreen } from "@shared/rbac-access";
import { hasPermission } from "@/lib/access";
import type { loadGamification, loadQuality } from "../../../backend/local/modules";
import { CardGridSkeleton } from "@/components/loading/skeletons";

const categories = [
  { id: "all", label: "Todos", icon: Activity, codes: OPERATIONAL_METRIC_CODES, teamTypes: [] },
  { id: "primary", label: "eSF / eAP (7)", icon: Users, codes: APS_INDICATOR_GROUPS.primary.codes, teamTypes: ["70", "76"] },
  { id: "dental", label: "eSB (6)", icon: Users, codes: APS_INDICATOR_GROUPS.dental.codes, teamTypes: ["71"] },
  { id: "multi", label: "eMulti (2)", icon: Building2, codes: APS_INDICATOR_GROUPS.multi.codes, teamTypes: ["72"] },
  { id: "territorial", label: "CVAT (6)", icon: Target, codes: APS_INDICATOR_GROUPS.territorial.codes, teamTypes: ["70", "76"] },
] as const;

export default function Dashboard() {
  const [categoryId, setCategoryId] = useState("all");
  const { user } = useAuth();
  const has = (permission: string) => hasPermission(user, permission);
  const canIndicators = has("module:indicadores-aps");
  const canQuality = has("page:qualidade-dados");
  const canOpen = (href: string) => canOpenScreen(user, href);
  const scope = usePecScope();
  const panel = usePecPanel(canIndicators ? scope.team : undefined, scope.month);
  const quality = useQuery({
    queryKey: ["pec-module", "quality", scope.team?.cnes, scope.team?.ine],
    enabled: canQuality && Boolean(scope.team), staleTime: 60_000, retry: false,
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof loadQuality>>>("quality", scope.linkParams, signal),
  });
  const ranking = useQuery({
    queryKey: ["pec-module", "gamification", scope.month],
    enabled: canIndicators && Boolean(scope.month), staleTime: 300_000, retry: false,
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof loadGamification>>>("gamification", new URLSearchParams({ month: scope.month }), signal),
  });
  const rankedTeams = ranking.data?.teams.filter(team => team.position !== null).slice(0, 3) ?? [];
  const category = categories.find(item => item.id === categoryId) ?? categories[0];
  const selectedMetrics = panel.data?.indicators ?? [];
  const ready = selectedMetrics.filter(metric =>
    metric.history.some(result => result.referenceMonth === scope.month && result.status === "READY")).length;
  const visible = selectedMetrics.filter(metric => category.codes.some(code => code === metric.code));
  const loading = scope.directory.isPending || Boolean(canIndicators && scope.team && panel.isPending);
  const error = scope.directory.error ?? (canIndicators ? panel.error : null);

  function changeCategory(next: string) {
    setCategoryId(next);
    const target = categories.find(item => item.id === next);
    if (!target || target.teamTypes.length === 0 || target.teamTypes.some(code => code === scope.team?.typeCode)) return;
    const teams = scope.teams.filter(team => target.teamTypes.some(code => code === team.typeCode));
    const preferred = teams.find(team => team.cnes === scope.team?.cnes) ?? teams.find(team => team.hasRoster) ?? teams[0];
    if (preferred) scope.selectTeam(preferred);
  }

  const metricsWithResult = selectedMetrics.map(metric => ({ code: metric.code, result: metric.history.find(entry => entry.referenceMonth === scope.month) }));
  const attention = metricsWithResult.filter(item => item.result?.status === "READY" && item.result.concept === "regular").map(item => item.code);
  const linkFor = (code: string) => canOpen(`/indicador/${code}`) ? `/indicador/${code}?${scope.linkParams}` : null;
  const firstAttention = attention[0] ? linkFor(attention[0]) : null;
  const activePeople = quality.data?.activePeople;
  const withoutDocument = quality.data?.withoutDocument;
  const shortcuts = [
    canOpen("/relatorios/imunizacao") && { href: `/relatorios/imunizacao?${scope.linkParams}`, icon: Syringe, label: "Consultar imunização",
      note: "Doses aplicadas no PEC; a taxa de cobertura exige a população de referência." },
    canOpen("/acs") && { href: `/acs?${scope.linkParams}`, icon: Home, label: "Consultar visitas no PEC", note: "Visitas domiciliares dos ACS." },
    canOpen("/vinculo-acompanhamento/cadastro-individual") && { href: `/vinculo-acompanhamento/cadastro-individual?${scope.linkParams}`, icon: Users,
      label: "Cadastro individual", note: "Cidadãos vinculados à equipe." },
  ].filter(item => Boolean(item)) as { href: string; icon: LucideIcon; label: string; note: string }[];

  return (
    <div className="min-h-screen">
      <PageHeader title="Saúde Brasil 360" subtitle="Sistema de Monitoramento da Atenção Primária à Saúde"
        onRefresh={() => void (canIndicators && scope.team ? panel.refetch() : scope.directory.refetch())} refreshDisabled={loading}
        actions={<>
          <Badge variant="ok" className="px-3 py-1"><Activity aria-hidden="true" /> PEC local</Badge>
          {canOpen("/relatorios") && <Button variant="outline" size="sm" className="max-sm:min-h-11" asChild><Link to={`/relatorios?${scope.linkParams}`}><FileDown className="size-4" aria-hidden="true" /> Exportar</Link></Button>}
        </>} />
      <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
          teams={scope.unitTeams.map(team => ({ id: team.ine, name: team.name }))}
          onReset={() => { setCategoryId("all"); scope.reset(); }} pecScope maxCompetence={scope.currentMonth} />
        {error && <PecErrorNotice error={error} failedAt={canIndicators && panel.error ? panel.errorUpdatedAt : undefined}
          onRetry={() => void (scope.directory.error ? scope.directory.refetch() : panel.refetch())} retrying={scope.directory.isFetching || panel.isFetching} />}
        {loading && !canIndicators && <CardGridSkeleton count={3} label="Consultando a fonte do PEC local…" />}

        {(canIndicators || canQuality) && <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {canIndicators && <>
            <StatsCard title="Precisam de atenção" value={panel.data ? attention.length : "—"} icon={AlertTriangle}
              subtitle={!panel.data ? "No recorte selecionado" : attention.length ? `${attention.join(", ")} em Regular` : "Nenhum indicador em Regular"}
              action={firstAttention && <Link to={firstAttention} className="inline-flex min-h-6 items-center text-sm font-medium text-primary underline underline-offset-4 max-sm:min-h-11">Ver {attention[0]}</Link>} />
            <StatsCard title="Indicadores apurados" value={panel.data ? `${ready} de ${selectedMetrics.length}` : "—"} subtitle="No recorte selecionado" icon={TrendingUp} />
            <StatsCard title="Equipes ativas" value={scope.directory.data ? scope.teams.length : "—"} subtitle="Cadastradas no PEC" icon={Users} />
          </>}
          {canQuality && <StatsCard title="Problemas de dados" icon={Shield}
            value={withoutDocument === undefined ? "—" : activePeople === undefined ? withoutDocument : `${withoutDocument.toLocaleString("pt-BR")} de ${activePeople.toLocaleString("pt-BR")}`}
            subtitle={quality.error ? "Consulta de qualidade indisponível" : "Cadastros ativos sem CPF e CNS"}
            action={canOpen("/qualidade") && withoutDocument ? <Link to={`/qualidade?${scope.linkParams}`} className="inline-flex min-h-6 items-center text-sm font-medium text-primary underline underline-offset-4 max-sm:min-h-11">Corrigir cadastros</Link> : undefined} />}
        </div>}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-4">
          {canIndicators && <div className="min-w-0 space-y-4 xl:col-span-3">
            <Tabs value={category.id} onValueChange={changeCategory}>
              <TabsList className="h-auto flex-wrap justify-start border bg-card">
                {categories.map(({ id, label, icon: Icon }) => (
                  <TabsTrigger value={id} key={id} className="gap-1.5 max-sm:min-h-11"><Icon className="size-4" aria-hidden="true" /> {label}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {loading ? <CardGridSkeleton label="Consultando a fonte do PEC local…" className="grid-cols-1 md:grid-cols-2 lg:grid-cols-3" /> : (
              <IndicatorGrid className="lg:grid-cols-3" linkFor={linkFor} onRetry={() => void panel.refetch()} retrying={panel.isFetching}
                failedAt={panel.dataUpdatedAt || undefined}
                items={visible.map(metric => ({
                  code: metric.code, name: INDICATOR_NAMES[metric.code], category: categoryOf(metric.code),
                  result: metric.history.find(entry => entry.referenceMonth === scope.month),
                }))} />
            )}
            {!loading && !error && visible.length === 0 && (
              <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                {scope.team ? "O recorte selecionado não tem indicadores desta categoria." : "O PEC não retornou uma unidade e equipe para consulta."}
              </p>
            )}
          </div>}
          <aside className={`min-w-0 space-y-6 ${canIndicators ? "" : "xl:col-span-4"}`}>
            {canQuality && <Card className="overflow-hidden shadow-none">
              <PanelHeader icon={Shield} title="Qualidade dos Dados" />
              <CardContent className="space-y-4 p-4">
                {quality.error ? <PecErrorNotice error={quality.error} failedAt={quality.errorUpdatedAt} onRetry={() => void quality.refetch()}
                  retrying={quality.isFetching} className="p-3" /> : <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-sm text-muted-foreground">Cadastros ativos</dt>
                    <dd className="mt-1 text-2xl font-bold leading-tight tabular-nums text-foreground">{activePeople?.toLocaleString("pt-BR") ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Sem CPF e CNS</dt>
                    <dd className="mt-1 text-2xl font-bold leading-tight tabular-nums text-foreground">{withoutDocument?.toLocaleString("pt-BR") ?? "—"}</dd>
                  </div>
                </dl>}
                {canOpen("/qualidade") && <Button variant="outline" size="sm" className="max-sm:min-h-11" asChild><Link to={`/qualidade?${scope.linkParams}`}>Consultar qualidade de dados</Link></Button>}
              </CardContent>
            </Card>}
            {canIndicators && <Card className="overflow-hidden shadow-none">
              <PanelHeader icon={Trophy} title="Ranking das Equipes" />
              <CardContent className="space-y-3 p-4 text-sm">
                {rankedTeams.length ? <ol className="divide-y rounded-lg border">
                  {rankedTeams.map(team => <li key={`${team.cnes}/${team.ine}`} className="flex items-baseline gap-3 px-3 py-2">
                    <span className="w-8 shrink-0 font-bold tabular-nums text-primary">{team.position}º</span>
                    <span className="min-w-0 flex-1 font-medium text-foreground">{team.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{team.score?.toLocaleString("pt-BR")} pts</span>
                  </li>)}
                </ol> : ranking.error ? <PecErrorNotice error={ranking.error} title="Ranking indisponível neste recorte." failedAt={ranking.errorUpdatedAt}
                  onRetry={() => void ranking.refetch()} retrying={ranking.isFetching} className="p-3" />
                  : <p role="status" className="text-muted-foreground">{ranking.isFetching ? "Consultando o ranking…" : "Nenhuma equipe pontuada nesta competência."}</p>}
                {canOpen("/gamificacao") && <Button variant="outline" size="sm" className="max-sm:min-h-11" asChild><Link to={`/gamificacao?${scope.linkParams}`}>Ver ranking</Link></Button>}
              </CardContent>
            </Card>}
            <Card className="shadow-none">
              <PanelHeader icon={Database} title="Fonte dos dados" />
              <CardContent className="space-y-3 p-4 text-sm text-muted-foreground">
                <p>PEC local · Saúde Brasil 360</p>
                {scope.team && <p>{scope.team.name} · {scope.team.unitName}</p>}
                {canIndicators && panel.data?.sourceThrough && <p className="tabular-nums">Corte observado {panel.data.sourceThrough.split("-").reverse().join("/")}</p>}
                {canIndicators && panel.data?.cache.status === "HIT" && <p>Agregados em cache</p>}
              </CardContent>
            </Card>
            {shortcuts.length > 0 && <Card className="shadow-none">
              <PanelHeader icon={ArrowRight} title="Atalhos" />
              <CardContent className="p-0">
                <ul className="divide-y">
                  {shortcuts.map(({ href, icon: Icon, label, note }) => <li key={href}>
                    <Link to={href} className="flex min-h-11 items-start gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0"><span className="block font-medium text-primary">{label}</span><span className="block text-muted-foreground">{note}</span></span>
                    </Link>
                  </li>)}
                </ul>
              </CardContent>
            </Card>}
          </aside>
        </div>
      </div>
    </div>
  );
}

function categoryOf(code: string) {
  return code.startsWith("CVAT") ? "CVAT" : code.startsWith("B") ? "eSB" : code.startsWith("M") ? "eMulti" : "eSF / eAP";
}

/** Cabeçalho plano dos blocos do painel: ícone no azul lavado e título; a cor de situação fica para a situação. */
function PanelHeader({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <CardHeader className="flex-row items-center gap-3 space-y-0 border-b p-4">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary" aria-hidden="true">
        <Icon className="size-5" />
      </span>
      <h2 className="text-base font-semibold leading-tight text-foreground">{title}</h2>
    </CardHeader>
  );
}
