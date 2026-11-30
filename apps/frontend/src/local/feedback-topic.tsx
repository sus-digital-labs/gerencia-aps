import { useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Activity, Info, Users } from "lucide-react";
import { INDICATOR_NAMES, isCarePracticeNominalCode, NOMINAL_METRIC_CODES } from "@shared/aps-indicators";
import { getIndicatorPractices } from "@shared/indicator-practices";
import { getIndicatorGuidance, getCareGuidance } from "@shared/care-guidance";
import { FEEDBACK_TOPICS, findTopic, TOPIC_BASE, type FeedbackTopicGroup } from "@shared/feedback-topics";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { formatCompetence } from "@/components/indicators/competence";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ConceptChip, conceptStatus, PecStatusChip } from "@/components/indicators/StatusChip";
import { CardGridSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { feedbackScopedHref } from "./feedback";
import { NominalTable } from "./nominal";
import { formatPecNumber, formatPecValue, usePecPanel, usePecScope } from "./pec";

const typeCodesByGroup: Record<FeedbackTopicGroup, readonly string[]> = {
  primary: ["70", "76"],
  dental: ["71"],
  multi: ["72"],
};

/**
 * Página de um tema de Indicadores APS. Os cartões que abrem esta tela são os mesmos do êSUS Feedback legado
 * (Saúde mulher, Gestantes puérperas, Pessoa diabética…), mas cada página já abre recortada no seu indicador:
 * lista nominal, percentual e o passo a passo de como resolver cada pendência.
 */
export function FeedbackTopicPage({ group }: { group: FeedbackTopicGroup }) {
  const { topic: slug } = useParams();
  const topic = findTopic(group, slug);
  const scope = usePecScope(true, typeCodesByGroup[group]);
  const [tab, setTab] = useState("pessoas");
  const [contribution, setContribution] = useState<"" | "pending" | "counted">("");
  const panel = usePecPanel(scope.team, scope.month, topic ? [topic.code] : []);
  if (!topic) return <Navigate to={feedbackScopedHref(TOPIC_BASE[group], scope.linkParams)} replace />;
  const metric = panel.data?.indicators.find(item => item.code === topic.code);
  const result = metric?.history.find(item => item.referenceMonth === scope.month);
  const ready = result?.status === "READY" ? result : undefined;
  const nominalCode = NOMINAL_METRIC_CODES.find(item => item === topic.code);
  const isCare = isCarePracticeNominalCode(topic.code);
  const practices = getIndicatorPractices(topic.code);
  const guidance = getIndicatorGuidance(topic.code);
  const others = FEEDBACK_TOPICS[group].filter(item => item.code !== topic.code);
  return (
    <div className="min-h-screen">
      <PageHeader title={topic.title} subtitle={topic.note} icon={Activity}
        back={{ to: feedbackScopedHref(TOPIC_BASE[group], scope.linkParams), label: `Voltar para ${group === "primary" ? "eSF / eAP" : group === "dental" ? "eSB" : "eMulti"}` }}
        onRefresh={() => void panel.refetch()} refreshing={panel.isFetching} refreshDisabled={!scope.team} />
      <section className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
          teams={scope.unitTeams.map(team => ({ id: team.ine, name: team.name }))} onReset={scope.reset}
          pecScope maxCompetence={scope.currentMonth} />
        {(scope.directory.isPending || (scope.team && panel.isPending)) && <CardGridSkeleton count={2} label="Consultando o indicador no PEC…" className="grid-cols-1 lg:grid-cols-2" />}
        {scope.directory.error && <PecErrorNotice error={scope.directory.error} failedAt={scope.directory.errorUpdatedAt}
          onRetry={() => void scope.directory.refetch()} retrying={scope.directory.isFetching} />}
        {panel.error && <PecErrorNotice error={panel.error} failedAt={panel.errorUpdatedAt} onRetry={() => void panel.refetch()} retrying={panel.isFetching} />}
        {scope.directory.isSuccess && !scope.team && (
          <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nenhuma equipe desta modalidade no escopo.</p>
        )}
        {scope.team && panel.data && (
          <Tabs value={tab} onValueChange={setTab} className="space-y-3">
            <TabsList className="h-auto flex-wrap justify-start border bg-card">
              <TabsTrigger value="pessoas" className="gap-1.5 max-sm:min-h-11"><Users className="size-4" aria-hidden="true" /> Pessoas</TabsTrigger>
              <TabsTrigger value="percentual" className="gap-1.5 max-sm:min-h-11"><Activity className="size-4" aria-hidden="true" /> Percentual</TabsTrigger>
              <TabsTrigger value="resolver" className="gap-1.5 max-sm:min-h-11"><Info className="size-4" aria-hidden="true" /> Como resolver</TabsTrigger>
            </TabsList>
            <TabsContent value="pessoas" className="space-y-3">
              {nominalCode ? <>
                <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card px-3 py-2 text-sm">
                  <span className="font-semibold text-foreground">Situação</span>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" className="size-4" checked={contribution === "pending"}
                      onChange={event => setContribution(event.target.checked ? "pending" : "")} />
                    Parcialmente
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" className="size-4" checked={contribution === "counted"}
                      onChange={event => setContribution(event.target.checked ? "counted" : "")} />
                    Totalmente
                  </label>
                  <span className="text-xs text-muted-foreground">Parcialmente: falta ao menos uma boa prática. Totalmente: todas as boas práticas aplicáveis foram cumpridas.</span>
                </div>
                <NominalTable team={scope.team} month={scope.month} code={nominalCode}
                  contribution={contribution || undefined}
                  initialContribution={contribution || undefined}
                  summary={ready ? { numerator: ready.numerator, denominator: ready.denominator, value: ready.value } : undefined} />
              </> : <Card className="shadow-none"><CardContent className="pt-6 text-sm text-muted-foreground">
                Este indicador não tem lista nominal por pessoa no PEC local. Use a aba Percentual e o painel Resultado Indicadores Qualidade.
              </CardContent></Card>}
            </TabsContent>
            <TabsContent value="percentual" className="space-y-3">
              <Card className="shadow-none" data-indicator-code={topic.code} data-pec-status={result?.status}>
                <CardHeader className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{topic.code} · {INDICATOR_NAMES[topic.code]}</CardTitle>
                    <PecStatusChip result={result} />
                    {ready && conceptStatus(ready.concept) && <ConceptChip concept={ready.concept} />}
                  </div>
                  <p className="text-sm text-muted-foreground">{scope.team.name} · competência {formatCompetence(scope.month)}</p>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p className="text-3xl font-bold tabular-nums text-foreground">{ready ? formatPecValue(ready) : "—"}</p>
                  {ready && <p className="tabular-nums text-muted-foreground">
                    {formatPecNumber.format(ready.numerator)} de {formatPecNumber.format(ready.denominator)} · {Math.max(0, ready.denominator - ready.numerator)} pendente(s)
                  </p>}
                </CardContent>
              </Card>
              <Card className="overflow-hidden shadow-none">
                <p className="border-b px-4 py-3 text-sm text-muted-foreground">Histórico por competência</p>
                {metric?.history.length ? <Table>
                  <TableHeader><TableRow>
                    <TableHead>Competência</TableHead><TableHead className="text-right">Resultado</TableHead>
                    <TableHead className="text-right">Numerador</TableHead><TableHead className="text-right">Denominador</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>{metric.history.map(item => <TableRow key={item.referenceMonth}>
                    <TableCell className="whitespace-nowrap">{formatCompetence(item.referenceMonth)}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.status === "READY" ? formatPecValue(item) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.status === "READY" ? formatPecNumber.format(item.numerator) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.status === "READY" ? formatPecNumber.format(item.denominator) : "—"}</TableCell>
                    <TableCell><PecStatusChip result={item} /></TableCell>
                  </TableRow>)}</TableBody>
                </Table> : <p role="status" className="p-4 text-sm text-muted-foreground">Sem histórico para este indicador nesta equipe.</p>}
              </Card>
            </TabsContent>
            <TabsContent value="resolver" className="space-y-3">
              <Card className="shadow-none"><CardContent className="space-y-3 pt-6 text-sm">
                <h2 className="font-semibold text-foreground">{topic.title}: como resolver</h2>
                {guidance && <>
                  <p className="text-muted-foreground">{guidance.summary}</p>
                  <ol className="list-decimal space-y-1 pl-5">{guidance.steps.map(step => <li key={step}>{step}</li>)}</ol>
                </>}
              </CardContent></Card>
              {isCare && <Card className="overflow-hidden shadow-none">
                <p className="border-b px-4 py-3 text-sm text-muted-foreground">Boas práticas e o passo a passo de cada pendência</p>
                <ul className="divide-y">
                  {practices.map(item => <li key={item.id} className="space-y-1 p-4">
                    <p className="font-medium text-foreground">{item.label} <span className="text-xs font-normal tabular-nums text-muted-foreground">({item.weight} pts)</span></p>
                    <p className="text-sm text-muted-foreground">{getCareGuidance(topic.code, item.id)?.summary}</p>
                    <details className="rounded-lg border bg-card">
                      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-primary">Como resolver</summary>
                      <ol className="list-decimal space-y-1 border-t px-3 py-2 pl-7 text-sm text-muted-foreground">
                        {getCareGuidance(topic.code, item.id)?.steps.map(step => <li key={step}>{step}</li>)}
                      </ol>
                    </details>
                  </li>)}
                </ul>
              </Card>}
              <Card className="shadow-none"><CardContent className="pt-6 text-sm text-muted-foreground">
                Outros temas desta modalidade: {others.map(item => item.title).join(" · ")}. Use os cartões de {group === "primary" ? "eSF / eAP" : group === "dental" ? "eSB" : "eMulti"} para trocar de tema.
              </CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
        {scope.team && panel.isPending && tab === "percentual" && <TableSkeleton rows={4} columns={5} label="Consultando indicador…" />}
      </section>
    </div>
  );
}
