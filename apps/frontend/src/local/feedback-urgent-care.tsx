import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Hospital, XCircle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { currentApsCompetence, firstApsCompetence } from "@shared/aps-competence";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import type { listUrgentCareUnits, loadUrgentCare } from "../../../backend/local/urgent-care";
import { CompetenceSelect, EmptyValue, PageHeader, ScrollCue, StackedRows, feedbackScopedHref, plural, selectClass } from "./feedback";
import { formatPecNumber, pecJson } from "./pec";

const tabs = { dia: "Dia", mes: "Mês", espera: "Espera", classificacao: "Classificação" } as const;
type View = keyof typeof tabs;
type Rows = Awaited<ReturnType<typeof loadUrgentCare>>["rows"];
const scales = {
  PEC: [["PEC_ALTA", "Alta"], ["PEC_INTERMEDIARIA", "Intermediária"], ["PEC_BAIXA", "Baixa"], ["PEC_NAO_AGUDA", "Não aguda"]],
  UPA: [["UPA_EMERGENCIA", "Emergência"], ["UPA_MUITO_URGENTE", "Muito urgente"], ["UPA_URGENTE", "Urgente"],
    ["UPA_POUCO_URGENTE", "Pouco urgente"], ["UPA_NAO_URGENTE", "Não urgente"]],
} as const;
type Scale = keyof typeof scales;
const formatPeriod = (value: string) => value.split("-").reverse().join("/");
const numberCell = "text-right tabular-nums";

// Celular: cada dia (ou mês) vira um cartão com o total primeiro e as classificações como rótulo e número.
function VolumeTable({ rows, view, scale }: { rows: Rows; view: "dia" | "mes"; scale: Scale }) {
  const categories = [...scales[scale], [null, "Sem classificação"]] as const;
  const counts = new Map<string, Map<string | null, number>>();
  let excluded = 0;
  for (const row of rows) {
    if (!categories.some(([code]) => code === row.classification)) {
      excluded += row.total;
      continue;
    }
    const bucket = counts.get(row.period) ?? new Map();
    bucket.set(row.classification, row.total);
    counts.set(row.period, bucket);
  }
  const totalLabel = view === "dia" ? "Total do dia" : "Total do mês";
  const totalOf = (bucket: Map<string | null, number>) => [...bucket.values()].reduce((sum, total) => sum + total, 0);
  return <>
    {excluded > 0 && <p className="text-sm text-muted-foreground">
      {formatPecNumber.format(excluded)} {plural(excluded, "registro pertence", "registros pertencem")} a outras classificações. Consulte a aba Classificação para ver todos os códigos.
    </p>}
    <ScrollCue className="hidden md:block">
    <Table aria-label={view === "dia" ? "Classificação por dia" : "Classificação por mês"}>
      <TableHeader><TableRow>
        <TableHead>{tabs[view]}</TableHead>
        {categories.map(([code, label]) => <TableHead key={code ?? "unclassified"} className="text-right">{label}</TableHead>)}
        <TableHead className="text-right">{totalLabel}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{[...counts].map(([period, bucket]) => <TableRow key={period}>
        <TableCell className="tabular-nums">{formatPeriod(period)}</TableCell>
        {categories.map(([code]) => <TableCell key={code ?? "unclassified"} className={numberCell}>
          {formatPecNumber.format(bucket.get(code) ?? 0)}
        </TableCell>)}
        <TableCell className={`${numberCell} font-medium`}>{formatPecNumber.format(totalOf(bucket))}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
    </ScrollCue>
    <StackedRows label={view === "dia" ? "Classificação por dia" : "Classificação por mês"} items={[...counts].map(([period, bucket]) => ({
      key: period, title: <span className="tabular-nums">{formatPeriod(period)}</span>,
      fields: [
        { label: totalLabel, value: formatPecNumber.format(totalOf(bucket)), numeric: true },
        ...categories.map(([code, label]) => ({ label, value: formatPecNumber.format(bucket.get(code) ?? 0), numeric: true })),
      ],
    }))} />
    {counts.size === 0 && <p role="status">Nenhum atendimento no recorte deste protocolo.</p>}
  </>;
}

function WaitTable({ rows }: { rows: Rows }) {
  const days = new Map<string, { measured: number; minutes: number; total: number }>();
  for (const row of rows) {
    const entry = days.get(row.period) ?? { measured: 0, minutes: 0, total: 0 };
    entry.measured += row.measured;
    entry.minutes += (row.waitMinutes ?? 0) * row.measured;
    entry.total += row.total;
    days.set(row.period, entry);
  }
  const average = (entry: { measured: number; minutes: number }) => entry.measured ? formatPecNumber.format(entry.minutes / entry.measured) : <EmptyValue />;
  return <>
    <p className="max-w-[75ch] text-sm text-muted-foreground">Intervalo registrado entre a entrada na lista do PEC e o início da primeira consulta. Registros tardios e horários incoerentes ficam fora da média.</p>
    <ScrollCue className="hidden md:block">
    <Table aria-label="Espera por dia">
      <TableHeader><TableRow><TableHead>Dia</TableHead><TableHead className="text-right">Com horário de consulta</TableHead><TableHead className="text-right">Total do dia</TableHead>
        <TableHead className="text-right">Espera média (minutos)</TableHead></TableRow></TableHeader>
      <TableBody>{[...days].map(([period, entry]) => <TableRow key={period}>
        <TableCell className="tabular-nums">{formatPeriod(period)}</TableCell><TableCell className={numberCell}>{formatPecNumber.format(entry.measured)}</TableCell>
        <TableCell className={numberCell}>{formatPecNumber.format(entry.total)}</TableCell>
        <TableCell className={`${numberCell} font-medium`}>{average(entry)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
    </ScrollCue>
    <StackedRows label="Espera por dia" items={[...days].map(([period, entry]) => ({
      key: period, title: <span className="tabular-nums">{formatPeriod(period)}</span>,
      fields: [
        { label: "Espera média (minutos)", value: average(entry), numeric: true },
        { label: "Total do dia", value: formatPecNumber.format(entry.total), numeric: true },
        { label: "Com horário de consulta", value: formatPecNumber.format(entry.measured), numeric: true },
      ],
    }))} />
  </>;
}

function ClassificationTable({ rows }: { rows: Rows }) {
  const groups = new Map<string | null, { label: string; total: number }>();
  for (const row of rows) {
    const group = groups.get(row.classification) ?? { label: row.label ?? "Sem classificação", total: 0 };
    group.total += row.total;
    groups.set(row.classification, group);
  }
  return <Table aria-label="Atendimentos por classificação">
    <TableHeader><TableRow><TableHead>Classificação</TableHead><TableHead>Protocolo</TableHead>
      <TableHead className="text-right">Atendimentos</TableHead></TableRow></TableHeader>
    <TableBody>{[...groups].map(([code, entry]) => <TableRow key={code ?? "unclassified"}>
      <TableCell>{entry.label}</TableCell><TableCell>{code?.split("_")[0] ?? <EmptyValue />}</TableCell>
      <TableCell className={`${numberCell} font-medium`}>{formatPecNumber.format(entry.total)}</TableCell>
    </TableRow>)}</TableBody>
  </Table>;
}

export function FeedbackUrgentCarePage() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("dia");
  const [scale, setScale] = useState<Scale>("PEC");
  const current = currentApsCompetence();
  const requestedMonth = params.get("competencia") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) &&
    requestedMonth >= firstApsCompetence && requestedMonth <= current ? requestedMonth : current;
  const units = useQuery({
    queryKey: ["pec-urgent-care-units"], retry: false,
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof listUrgentCareUnits>>>("upa/unidades", undefined, signal),
  });
  const unit = units.data?.find(item => item.cnes === params.get("cnes")) ?? units.data?.[0];
  const report = useQuery({
    queryKey: ["pec-urgent-care-classification", unit?.cnes, month, view],
    queryFn: ({ signal }) => {
      if (!unit) throw new Error("Selecione um estabelecimento.");
      return pecJson<Awaited<ReturnType<typeof loadUrgentCare>>>("upa/classificacao",
        new URLSearchParams({ cnes: unit.cnes, month, view }), signal);
    },
    enabled: Boolean(unit), retry: false,
  });
  const showScale = view === "dia" || view === "mes";
  const rows = report.data?.rows;
  function update(key: "cnes" | "competencia", value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === "cnes") next.delete("ine");
    setParams(next);
  }
  return <section className="bg-background px-4 py-6 sm:px-8">
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader back={{ to: feedbackScopedHref("/feedback/upa", params), label: "Voltar para UPA" }} icon={Hospital} title="Atendimentos classificação"
        note="Entradas na lista de atendimento do pronto atendimento por classificação de risco, e a espera até a primeira consulta." />
      {units.isPending && <StatsRowSkeleton count={3} label="Carregando estabelecimentos…" />}
      {units.error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{units.error.message}</p>}
      {unit && <Card><CardContent className="grid gap-4 p-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium">Unidade de Saúde
            <select className={selectClass} value={unit.cnes} onChange={event => update("cnes", event.target.value)}>
              {units.data?.map(item => <option key={item.cnes} value={item.cnes}>{item.name}</option>)}
            </select>
          </label>
          <CompetenceSelect value={month} min={firstApsCompetence} max={current} onChange={value => update("competencia", value)} />
          {showScale && <label className="flex flex-col gap-1.5 text-sm font-medium">Protocolo
            <select className={selectClass} value={scale} onChange={event => setScale(event.target.value === "UPA" ? "UPA" : "PEC")}>
              <option value="PEC">PEC</option><option value="UPA">UPA</option>
            </select>
          </label>}
        </CardContent></Card>}
      {units.isSuccess && <Tabs value={view} onValueChange={value => setView(value as View)} className="space-y-3">
          <TabsList aria-label="Exibição dos atendimentos" className="h-auto w-full flex-wrap justify-start sm:w-auto">
            {Object.entries(tabs).map(([key, label]) => <TabsTrigger value={key} key={key} className="min-h-11 sm:min-h-8">{label}</TabsTrigger>)}
          </TabsList>
        <TabsContent value={view}>
          {!unit && <p role="status">Nenhum estabelecimento ativo de pronto atendimento (tipo CNES 73) está disponível no escopo do PEC local.</p>}
          {unit && report.isPending && <TableSkeleton rows={8} columns={view === "espera" ? 4 : view === "classificacao" ? 3 : 7} label="Consultando atendimentos…" />}
          {report.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-text">
            <XCircle aria-hidden="true" className="size-4 shrink-0" />{report.error.message}
            <Button type="button" variant="outline" className="min-h-11 text-foreground sm:min-h-9" onClick={() => void report.refetch()}>Tentar novamente</Button>
          </div>}
          {rows && <Card><CardContent className="space-y-3 p-4">
            {rows.length === 0 ? <p role="status">Nenhum atendimento encontrado no período.</p>
              : view === "dia" || view === "mes" ? <>
                <p className="text-sm text-muted-foreground">Entradas registradas na lista da unidade no período.</p>
                <VolumeTable rows={rows} view={view} scale={scale} />
              </> : view === "espera" ? <WaitTable rows={rows} /> : <ClassificationTable rows={rows} />}
          </CardContent></Card>}
        </TabsContent>
      </Tabs>}
    </div>
  </section>;
}
