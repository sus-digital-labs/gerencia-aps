import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { Link } from "react-router-dom";
import { APS_INDICATOR_GROUPS, INDICATOR_NAMES, type IndicatorCode } from "@shared/aps-indicators";
import { summarizeQuadrimestreForIndicator } from "@shared/aps-quadrimestre";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { formatCompetence } from "@/components/indicators/competence";
import { IndicatorGrid } from "@/components/indicators/IndicatorGrid";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ScrollCue } from "@/components/indicators/ScrollCue";
import { ConceptChip, conceptStatus, PecStatusChip } from "@/components/indicators/StatusChip";
import { CardGridSkeleton, StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import { useAuth } from "@/_core/hooks/useAuth";
import { canOpenScreen } from "@shared/rbac-access";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ReportData } from "../../../backend/local/reports-data";
import { feedbackScopedHref, FeedbackCardList, type CardEntry } from "./feedback";
import { FEEDBACK_TOPICS, topicHref } from "@shared/feedback-topics";
import { Baby, Droplets, HeartHandshake, HeartPulse, PersonStanding, Stethoscope, Users } from "lucide-react";
import { formatPecNumber, formatPecValue, pecJson, usePecPanel, usePecScope, type PecResult } from "./pec";

const modalities = {
  primary:{ title:"eSF / eAP", typeCodes:["70","76"] },
  multi:{ title:"eMulti",typeCodes:["72"] },
  dental:{ title:"eSB",typeCodes:["71"] },
};
type Modality = keyof typeof modalities;
type Scope = ReturnType<typeof usePecScope>;
const codesFor=(group:Modality)=>APS_INDICATOR_GROUPS[group].codes;
const isModality=(value:string):value is Modality=>value in modalities;

/** Ícones dos temas, na mesma ordem dos cartões do êSUS Feedback legado. */
const topicIcons:Record<string,CardEntry["icon"]>={C1:Users,C2:Baby,C3:HeartPulse,C4:Droplets,C5:Stethoscope,C6:PersonStanding,C7:HeartHandshake};
function topicCards(group:Modality):CardEntry[]{
  return FEEDBACK_TOPICS[group].map(topic=>({ title:topic.title, href:topicHref(group,topic.slug), note:topic.note, icon:topicIcons[topic.code] }));
}

function IndFrame({title,subtitle,scope,onRefresh,refreshing,children}: {
  title:string; subtitle?:string; scope:Scope; onRefresh?:()=>void; refreshing?:boolean; children:ReactNode;
}){
  return <div className="min-h-screen">
    <PageHeader title={title} subtitle={subtitle} icon={Activity} onRefresh={onRefresh} refreshing={refreshing} refreshDisabled={!scope.team}
      back={{ to: feedbackScopedHref("/feedback/indicadores-aps", scope.linkParams), label: "Voltar para Indicadores APS" }} />
    <section className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
        teams={scope.unitTeams.map(t=>({id:t.ine,name:t.name}))} onReset={scope.reset} pecScope maxCompetence={scope.currentMonth} />
      {scope.directory.isPending && <StatsRowSkeleton count={2} label="Carregando equipes…" />}
      {scope.directory.error && <PecErrorNotice error={scope.directory.error} failedAt={scope.directory.errorUpdatedAt}
        onRetry={()=>void scope.directory.refetch()} retrying={scope.directory.isFetching} />}
      {scope.directory.isSuccess && !scope.team && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nenhuma equipe desta modalidade no escopo.</p>}
      {children}
    </section>
  </div>;
}

export function FeedbackModalityPage({group}: {group:Modality}) {
  const mode=modalities[group];
  const scope=usePecScope(true,mode.typeCodes);
  const panel=usePecPanel(scope.team,scope.month,codesFor(group));
  const {user}=useAuth();
  return <IndFrame title={mode.title} scope={scope} onRefresh={()=>void panel.refetch()} refreshing={panel.isFetching}>
    {scope.team && panel.isPending && <CardGridSkeleton count={codesFor(group).length} label="Consultando indicadores no PEC…" className="grid-cols-1 md:grid-cols-2" />}
    {panel.error && <PecErrorNotice error={panel.error} failedAt={panel.errorUpdatedAt} onRetry={()=>void panel.refetch()} retrying={panel.isFetching} />}
    {/* Navegação igual à do êSUS Feedback: um cartão por tema, cada um abrindo só o seu indicador. */}
    <FeedbackCardList cards={topicCards(group)} scope={new URLSearchParams(scope.linkParams)} />
    {panel.data && <details className="rounded-xl border bg-card p-3">
      <summary className="cursor-pointer text-sm font-semibold text-primary">Ver o painel completo desta modalidade</summary>
      <div className="pt-3">
        <IndicatorGrid onRetry={()=>void panel.refetch()} retrying={panel.isFetching} failedAt={panel.dataUpdatedAt || undefined}
          linkFor={code=>canOpenScreen(user,`/indicador/${code}`) ? `/indicador/${code}?${scope.linkParams}` : null}
          items={panel.data.indicators.map(metric=>({code:metric.code,name:INDICATOR_NAMES[metric.code],category:mode.title,
            result:metric.history.find(item=>item.referenceMonth===scope.month)}))} />
      </div>
    </details>}
  </IndFrame>;
}

function resultValues(result:PecResult|undefined) {
  return result?.status==="READY"
    ? { value:formatPecValue(result), numerator:formatPecNumber.format(result.numerator), denominator:formatPecNumber.format(result.denominator),
      status: conceptStatus(result.concept) ? <ConceptChip concept={result.concept} /> : <PecStatusChip result={result} /> }
    : { value:"—", numerator:"—", denominator:"—", status:<PecStatusChip result={result} emptyLabel="Indisponível" /> };
}

/**
 * Resultado por linha. No celular vira lista empilhada (nome, classificação e números), para a coluna que responde à
 * pergunta não ficar fora da tela; do tablet em diante é tabela, com sinal de rolagem quando não couber.
 */
function ResultTable({rows,first}: {rows:{label:string; result?:PecResult}[];first:string}) {
  return <>
    <ul className="divide-y sm:hidden" aria-label={`Resultados por ${first.toLocaleLowerCase("pt-BR")}`}>
      {rows.map(({label,result})=>{
        const cells=resultValues(result);
        return <li key={label} className="space-y-2 p-4">
          <p className="font-medium text-foreground">{label}</p>
          <div>{cells.status}</div>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Resultado</dt><dd className="font-semibold tabular-nums">{cells.value}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Numerador</dt><dd className="tabular-nums">{cells.numerator}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Denominador</dt><dd className="tabular-nums">{cells.denominator}</dd></div>
          </dl>
        </li>;
      })}
    </ul>
    <ScrollCue className="max-sm:hidden">
      <Table>
        <TableHeader><TableRow>
          <TableHead>{first}</TableHead><TableHead className="text-right">Resultado</TableHead><TableHead className="text-right">Numerador</TableHead>
          <TableHead className="text-right">Denominador</TableHead><TableHead>Classificação</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map(({label,result})=>{
          const cells=resultValues(result);
          return <TableRow key={label}>
            <TableCell className="min-w-48 font-medium">{label}</TableCell>
            <TableCell className="text-right tabular-nums">{cells.value}</TableCell>
            <TableCell className="text-right tabular-nums">{cells.numerator}</TableCell>
            <TableCell className="text-right tabular-nums">{cells.denominator}</TableCell>
            <TableCell>{cells.status}</TableCell>
          </TableRow>;
        })}</TableBody>
      </Table>
    </ScrollCue>
  </>;
}

const conceptRank:Record<string,number>={regular:1,suficiente:2,bom:3,"ótimo":4};
function Ranking({scope,code}: {scope:Scope;code:IndicatorCode}) {
  const {team,month}=scope;
  const query=useQuery({
    queryKey:["feedback-quality-ranking",team?.cnes,month,code],
    enabled:Boolean(team&&month),
    queryFn:({signal})=>pecJson<ReportData>("reports/comparativo",new URLSearchParams({
      cnes:team!.cnes,month,groupBy:"equipes",code,
    }),signal),
    retry:false,
  });
  const rows=(query.data?.sections[0]?.rows??[]).filter(row=>typeof row.value==="number");
  const ranked=[...rows].sort((a,b)=>(conceptRank[String(b.concept)]??0)-(conceptRank[String(a.concept)]??0) || String(a.team).localeCompare(String(b.team),"pt-BR"));
  return <>
    <p className="px-4 pt-4 text-sm text-muted-foreground">Ordem pela classificação local do indicador na unidade. Equipes com a mesma classificação ocupam a mesma faixa.</p>
    {query.isPending && <TableSkeleton rows={4} columns={4} label="Calculando o comparativo…" className="m-4" />}
    {query.error && <PecErrorNotice error={query.error} failedAt={query.errorUpdatedAt} onRetry={()=>void query.refetch()} retrying={query.isFetching} className="m-4" />}
    {query.data && (ranked.length ? <ScrollCue><Table>
      <TableHeader><TableRow><TableHead>Equipe</TableHead><TableHead>INE</TableHead><TableHead className="text-right">Resultado</TableHead><TableHead>Classificação</TableHead></TableRow></TableHeader>
      <TableBody>{ranked.map(row=><TableRow key={String(row.ine)}>
        <TableCell className="min-w-40">{row.team}</TableCell><TableCell className="tabular-nums">{row.ine}</TableCell>
        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatPecNumber.format(Number(row.value))} · {row.unit}</TableCell>
        <TableCell>{conceptStatus(row.concept == null ? null : String(row.concept)) ? <ConceptChip concept={String(row.concept)} /> : row.concept ?? row.assessment}</TableCell>
      </TableRow>)}</TableBody>
    </Table></ScrollCue> : <p role="status" className="p-4 text-sm text-muted-foreground">Nenhuma equipe com resultado para o indicador nesta unidade.</p>)}
  </>;
}

export function FeedbackQualityPage() {
  const [group,setGroup]=useState<Modality>("primary");
  const [preferred,setPreferred]=useState<IndicatorCode>("C1");
  const [tab,setTab]=useState("team");
  const [periodMode,setPeriodMode]=useState<"month"|"quadrimestre">("month");
  const {user}=useAuth();
  const scope=usePecScope(true,modalities[group].typeCodes);
  const codes:readonly IndicatorCode[]=codesFor(group);
  const code=codes.includes(preferred) ? preferred : codes[0];
  const panel=usePecPanel(scope.team,scope.month,codes);
  const metric=panel.data?.indicators.find(m=>m.code===code);
  const result=metric?.history.find(row=>row.referenceMonth===scope.month);
  return <IndFrame title="Resultado Indicadores Qualidade" scope={scope} onRefresh={()=>void panel.refetch()} refreshing={panel.isFetching}
    subtitle="Apuração do Saúde Brasil 360 sobre o PEC local. Períodos sem evidência suficiente mantêm a situação informada pelo indicador.">
    <Card className="shadow-none"><CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
      <div className="min-w-0 space-y-1">
        <span id="feedback-quality-modality" className="text-xs font-semibold text-muted-foreground">Modalidade</span>
        <Select value={group} onValueChange={value=>{ if(isModality(value)) setGroup(value); }}>
          <SelectTrigger aria-labelledby="feedback-quality-modality" className="w-full max-sm:min-h-11 [&>span]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(modalities).map(([key,value])=><SelectItem key={key} value={key}>{value.title}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="min-w-0 space-y-1">
        <span id="feedback-quality-indicator" className="text-xs font-semibold text-muted-foreground">Indicador</span>
        <Select value={code} onValueChange={value=>{ const next=codes.find(item=>item===value); if(next) setPreferred(next); }}>
          <SelectTrigger aria-labelledby="feedback-quality-indicator" aria-describedby="feedback-quality-indicator-scope"
            className="w-full max-sm:min-h-11 [&>span]:min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>{codes.map(item=><SelectItem key={item} value={item}>{item} · {INDICATOR_NAMES[item]}</SelectItem>)}</SelectContent>
        </Select>
        <p id="feedback-quality-indicator-scope" className="text-xs text-muted-foreground">Vale para Por Indicador, Ranking e Boas Práticas.</p>
      </div>
      <div className="min-w-0 space-y-1">
        <span className="text-xs font-semibold text-muted-foreground">Período</span>
        <div role="group" aria-label="Alternar entre Mês e Quadrimestre" className="grid h-9 grid-cols-2 rounded-md border bg-muted p-0.5 text-xs max-sm:h-11">
          <button
            type="button"
            onClick={() => setPeriodMode("month")}
            className={`rounded-sm font-medium transition-colors ${periodMode === "month" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            Competência mensal
          </button>
          <button
            type="button"
            onClick={() => setPeriodMode("quadrimestre")}
            className={`rounded-sm font-medium transition-colors ${periodMode === "quadrimestre" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            Quadrimestre
          </button>
        </div>
        <p className="text-xs text-muted-foreground">Consolidado NT 08/2026 sem média simples de percentuais.</p>
      </div>
    </CardContent></Card>
    {scope.team && panel.isPending && <TableSkeleton rows={4} columns={5} label="Consultando indicadores…" />}
    {panel.error && <PecErrorNotice error={panel.error} failedAt={panel.errorUpdatedAt} onRetry={()=>void panel.refetch()} retrying={panel.isFetching} />}
    {scope.team && <Tabs value={tab} onValueChange={setTab} className="space-y-3">
      <TabsList aria-label="Resultado de qualidade" className="h-auto flex-wrap justify-start border bg-card">
        <TabsTrigger value="team" className="max-sm:min-h-11">Por Equipe</TabsTrigger><TabsTrigger value="indicator" className="max-sm:min-h-11">Por Indicador</TabsTrigger>
        <TabsTrigger value="ranking" className="max-sm:min-h-11">Ranking</TabsTrigger><TabsTrigger value="actions" className="max-sm:min-h-11">Boas Práticas</TabsTrigger>
      </TabsList>
      <TabsContent value="team"><Card className="overflow-hidden shadow-none">
        <p className="border-b px-4 py-3 text-sm text-muted-foreground">
          {periodMode === "month"
            ? `Indicadores da equipe ${scope.team.name} em ${formatCompetence(scope.month)}.`
            : `Consolidado quadrimestral da equipe ${scope.team.name} para o quadrimestre de ${formatCompetence(scope.month)} (sem média simples mensal).`}
        </p>
        {periodMode === "month" ? (
          <ResultTable first="Indicador" rows={panel.data?.indicators.map(m=>({
            label:`${m.code} · ${INDICATOR_NAMES[m.code]}`,result:m.history.find(row=>row.referenceMonth===scope.month),
          }))??[]} />
        ) : (
          <ScrollCue><Table>
            <TableHeader><TableRow>
              <TableHead>Indicador</TableHead><TableHead>Quadrimestre</TableHead>
              <TableHead className="text-right">Resultado</TableHead><TableHead>Situação / Método</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(panel.data?.indicators ?? []).map(m => {
                const q = summarizeQuadrimestreForIndicator(m.code, m.history, scope.month, scope.currentMonth);
                return (
                  <TableRow key={m.code}>
                    <TableCell className="min-w-48 font-medium">{m.code} · {INDICATOR_NAMES[m.code]}</TableCell>
                    <TableCell className="whitespace-nowrap">{q?.quarter.shortLabel ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      {q?.status === "READY" ? `${formatPecNumber.format(q.value)}${q.unit === "percent" ? "%" : ""}` : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {q?.status === "READY" ? q.methodNote : (q?.reason ?? "Indisponível")}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table></ScrollCue>
        )}
      </Card></TabsContent>
      <TabsContent value="indicator"><Card className="overflow-hidden shadow-none">
        <p className="border-b px-4 py-3 text-sm text-muted-foreground">Histórico de {code} · {INDICATOR_NAMES[code]} por competência.</p>
        <ResultTable first="Competência" rows={metric?.history.map(item=>({label:formatCompetence(item.referenceMonth),result:item}))??[]} />
      </Card></TabsContent>
      <TabsContent value="ranking"><Card className="overflow-hidden shadow-none">{tab==="ranking" && <Ranking scope={scope} code={code} />}</Card></TabsContent>
      <TabsContent value="actions"><Card className="shadow-none"><CardContent className="space-y-3 p-4">
        <h2 className="font-semibold">{code} · {INDICATOR_NAMES[code]}</h2>
        {result?.evidence?.length ? <dl className="space-y-2 text-sm">{result.evidence.map(item=><div key={item.label} className="flex justify-between gap-3 border-b pb-2">
          <dt>{item.label}</dt><dd className="font-medium tabular-nums">{formatPecNumber.format(item.value)}</dd>
        </div>)}</dl> : <p role="status" className="text-sm text-muted-foreground">As evidências de práticas do recorte estão indisponíveis.</p>}
        {canOpenScreen(user,`/indicador/${code}`) && <Link className="inline-flex min-h-6 items-center text-sm text-primary underline underline-offset-4 max-sm:min-h-11" to={`/indicador/${code}?${scope.linkParams}`}>Abrir evidências do indicador</Link>}
      </CardContent></Card></TabsContent>
    </Tabs>}
  </IndFrame>;
}
