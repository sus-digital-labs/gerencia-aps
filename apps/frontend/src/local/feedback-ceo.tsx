import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Download, Stethoscope, XCircle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { currentApsCompetence, firstApsCompetence } from "@shared/aps-competence";
import {
  ceoGroupLabels, ceoGroupOf, ceoSource, ceoTypes, summarizeCeoGoals, type CeoRow, type CeoType,
} from "@shared/ceo";
import { csvCell } from "@shared/local-csv";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { listCeoUnits, loadCeoProduction } from "../../../backend/local/ceo";
import { CompetenceSelect, EmptyValue, PageHeader, ScrollCue, StackedRows, feedbackScopedHref, selectClass } from "./feedback";
import { formatPecNumber, pecJson } from "./pec";

const tabs = { producao: "Produção", meta: "Meta", profissional: "Por Profissional" } as const;
type View = keyof typeof tabs;
type Report = Awaited<ReturnType<typeof loadCeoProduction>>;
const groupColumns = ["basicos", "periodontia", "endodontia", "cirurgia"] as const;

type ProductionLine = { code: string; name: string | null; cbo: string | null; cboName: string | null; quantity: number };
function productionLines(rows: CeoRow[]) {
  const lines = new Map<string, ProductionLine>();
  for (const row of rows) {
    const key = `${row.code}:${row.cbo ?? ""}`;
    const line = lines.get(key) ?? { code: row.code, name: row.name, cbo: row.cbo, cboName: row.cboName, quantity: 0 };
    line.quantity += row.quantity;
    lines.set(key, line);
  }
  return [...lines.values()];
}

function professionalLines(rows: CeoRow[]) {
  const lines = new Map<string, { professional: string; cbo: string | null; cboName: string | null; groups: Record<string, number>; total: number }>();
  for (const row of rows) {
    const professional = row.professional ?? "Profissional não identificado";
    const key = `${professional}:${row.cbo ?? ""}`;
    const line = lines.get(key) ?? { professional, cbo: row.cbo, cboName: row.cboName, groups: {}, total: 0 };
    const group = ceoGroupOf(row.code) ?? "outros";
    line.groups[group] = (line.groups[group] ?? 0) + row.quantity;
    line.total += row.quantity;
    lines.set(key, line);
  }
  return [...lines.values()].sort((a, b) => b.total - a.total || a.professional.localeCompare(b.professional, "pt-BR"));
}

function exportProduction(report: Report, month: string, lines: ProductionLine[]) {
  const header = ["Sequência", "SIGTAP", "Procedimento", "CBO", "Ocupação", "Subgrupo da meta", "Quantidade"];
  const body = lines.map((line, index) => {
    const group = ceoGroupOf(line.code);
    return [index + 1, line.code, line.name, line.cbo, line.cboName, group ? ceoGroupLabels[group] : "", line.quantity];
  });
  const csv = `﻿${[header, ...body].map(row => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `ceo-producao-${report.unit.cnes}-${month}.csv`;
  link.click();
  // Revogar no mesmo ciclo do clique pode cancelar o download em alguns navegadores (mesmo intervalo dos Relatórios).
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const chipClass = "whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-primary";
const numberCell = "text-right tabular-nums";

/** Ocupação pelo nome, com o código CBO como texto secundário (o nome não fica escondido num title). */
function Occupation({ cbo, name }: { cbo: string | null; name: string | null }) {
  if (!cbo && !name) return <EmptyValue />;
  return <>{name ?? cbo}{name && cbo && <span className="block text-xs text-muted-foreground tabular-nums">CBO {cbo}</span>}</>;
}

/** Procedimento com o código SIGTAP numa linha própria (Open Sans tabular) e o subgrupo da meta em chip. */
function Procedure({ line }: { line: ProductionLine }) {
  const group = ceoGroupOf(line.code);
  return <>
    <span className="block">{line.name ?? <EmptyValue />}</span>
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-xs text-muted-foreground tabular-nums">SIGTAP {line.code}</span>
      {group && <span className={chipClass}>{ceoGroupLabels[group]}</span>}
    </span>
  </>;
}

function GoalStatus({ reached }: { reached: boolean }) {
  return reached
    ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-status-ok/15 px-2.5 py-0.5 text-xs font-semibold text-status-ok-text"><CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />Atingida</span>
    : <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-status-danger/10 px-2.5 py-0.5 text-xs font-semibold text-destructive-text"><XCircle className="size-3.5 shrink-0" aria-hidden="true" />Não atingida</span>;
}

// Celular: cada linha vira um cartão (Quantidade logo abaixo do procedimento, sem a Sequência); a tabela fica a partir de md.
function ProductionTable({ lines }: { lines: ProductionLine[] }) {
  return <>
    <ScrollCue className="hidden md:block">
    <Table aria-label="Produção do CEO">
      <TableHeader><TableRow>
        <TableHead className="text-right">Sequência</TableHead><TableHead>Procedimento</TableHead><TableHead>CBO</TableHead>
        <TableHead className="text-right">Quantidade</TableHead>
      </TableRow></TableHeader>
      <TableBody>{lines.map((line, index) => <TableRow key={`${line.code}:${line.cbo}`}>
        <TableCell className={numberCell}>{index + 1}</TableCell>
        <TableCell className="min-w-[16rem]"><Procedure line={line} /></TableCell>
        <TableCell><Occupation cbo={line.cbo} name={line.cboName} /></TableCell>
        <TableCell className={`${numberCell} font-medium`}>{formatPecNumber.format(line.quantity)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
    </ScrollCue>
    <StackedRows label="Produção do CEO" items={lines.map(line => ({
      key: `${line.code}:${line.cbo}`, title: <Procedure line={line} />,
      fields: [
        { label: "Quantidade", value: formatPecNumber.format(line.quantity), numeric: true },
        { label: "Ocupação", value: <Occupation cbo={line.cbo} name={line.cboName} /> },
      ],
    }))} />
  </>;
}

function GoalTable({ rows, type }: { rows: CeoRow[]; type: CeoType }) {
  const { goals, basicWithoutFlag, outsideList } = summarizeCeoGoals(rows, type);
  const percentOf = (goal: typeof goals[number]) => `${formatPecNumber.format(Math.round(goal.produced / goal.goal * 1000) / 10)}%`;
  const share = (goal: typeof goals[number]) => goal.share
    ? `${goal.group === "basicos" ? "Restauradores" : "Três ou mais raízes"}: ${formatPecNumber.format(goal.share.produced)} de ${formatPecNumber.format(goal.share.required)}`
    : null;
  return <div className="space-y-3">
    <ScrollCue className="hidden md:block">
    <Table aria-label="Meta do CEO">
      <TableHeader><TableRow>
        <TableHead>Subgrupo</TableHead><TableHead className="text-right">Meta mensal</TableHead>
        <TableHead className="text-right">Produção</TableHead><TableHead className="text-right">Percentual</TableHead>
        <TableHead>Regra complementar</TableHead><TableHead>Situação</TableHead>
      </TableRow></TableHeader>
      <TableBody>{goals.map(goal => <TableRow key={goal.group}>
        <TableCell>{ceoGroupLabels[goal.group]}</TableCell>
        <TableCell className={numberCell}>{formatPecNumber.format(goal.goal)}</TableCell>
        <TableCell className={numberCell}>{formatPecNumber.format(goal.produced)}</TableCell>
        <TableCell className={numberCell}>{percentOf(goal)}</TableCell>
        <TableCell className="text-sm tabular-nums">{share(goal) ?? <EmptyValue />}</TableCell>
        <TableCell><GoalStatus reached={goal.reached} /></TableCell>
      </TableRow>)}</TableBody>
    </Table>
    </ScrollCue>
    <StackedRows label="Meta do CEO" items={goals.map(goal => ({
      key: goal.group,
      title: <span className="flex flex-wrap items-center justify-between gap-2">{ceoGroupLabels[goal.group]}<GoalStatus reached={goal.reached} /></span>,
      fields: [
        { label: "Produção", value: `${formatPecNumber.format(goal.produced)} de ${formatPecNumber.format(goal.goal)}`, numeric: true },
        { label: "Percentual", value: percentOf(goal), numeric: true },
        ...(share(goal) ? [{ label: "Regra complementar", value: share(goal) }] : []),
      ],
    }))} />
    <ul className="max-w-[75ch] list-disc space-y-1 pl-5 text-sm text-muted-foreground">
      <li>Básicos contam apenas atendimentos marcados no PEC como paciente com necessidades especiais.
        {basicWithoutFlag > 0 && ` ${formatPecNumber.format(basicWithoutFlag)} procedimentos básicos sem essa marcação ficaram fora da meta.`}</li>
      <li>Restauradores precisam somar ao menos metade da meta de básicos; tratamentos e retratamentos em dentes com três ou mais raízes, ao menos 20% da meta de endodontia.</li>
      {outsideList > 0 && <li>{formatPecNumber.format(outsideList)} procedimentos odontológicos usam códigos fora da lista da portaria, como os criados depois de 2011 no SIGTAP. Eles aparecem em Produção e não entram na meta.</li>}
      <li>O tipo do CEO vem da habilitação no SCNES, que o PEC não replica. Confira o tipo selecionado antes de usar a situação.</li>
    </ul>
  </div>;
}

function ProfessionalTable({ rows }: { rows: CeoRow[] }) {
  const lines = professionalLines(rows);
  const groups = [...groupColumns, "outros"] as const;
  const groupLabel = (group: typeof groups[number]) => group === "outros" ? "Outros" : ceoGroupLabels[group];
  return <>
    <ScrollCue className="hidden md:block">
    <Table aria-label="Produção por profissional">
      <TableHeader><TableRow>
        <TableHead>Profissional</TableHead><TableHead>CBO</TableHead>
        {groupColumns.map(group => <TableHead key={group} className="text-right">{ceoGroupLabels[group]}</TableHead>)}
        <TableHead className="text-right">Outros</TableHead><TableHead className="text-right">Total</TableHead>
      </TableRow></TableHeader>
      <TableBody>{lines.map(line => <TableRow key={`${line.professional}:${line.cbo}`}>
        <TableCell>{line.professional}</TableCell><TableCell><Occupation cbo={line.cbo} name={line.cboName} /></TableCell>
        {groups.map(group => <TableCell key={group} className={numberCell}>
          {formatPecNumber.format(line.groups[group] ?? 0)}
        </TableCell>)}
        <TableCell className={`${numberCell} font-medium`}>{formatPecNumber.format(line.total)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
    </ScrollCue>
    <StackedRows label="Produção por profissional" items={lines.map(line => ({
      key: `${line.professional}:${line.cbo}`, title: line.professional,
      fields: [
        { label: "Total", value: formatPecNumber.format(line.total), numeric: true },
        { label: "Ocupação", value: <Occupation cbo={line.cbo} name={line.cboName} /> },
        ...groups.map(group => ({ label: groupLabel(group), value: formatPecNumber.format(line.groups[group] ?? 0), numeric: true })),
      ],
    }))} />
  </>;
}

export function FeedbackCeoPage() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("producao");
  const [search, setSearch] = useState("");
  const current = currentApsCompetence();
  const requestedMonth = params.get("competencia") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) &&
    requestedMonth >= firstApsCompetence && requestedMonth <= current ? requestedMonth : current;
  const type: CeoType = (ceoTypes as readonly string[]).includes(params.get("tipo") ?? "") ? params.get("tipo") as CeoType : "I";
  const units = useQuery({
    queryKey: ["pec-ceo-units"], retry: false,
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof listCeoUnits>>>("saude-bucal/ceo/unidades", undefined, signal),
  });
  const unit = units.data?.find(item => item.cnes === params.get("cnes")) ?? units.data?.[0];
  const report = useQuery({
    queryKey: ["pec-ceo-production", unit?.cnes, month],
    queryFn: ({ signal }) => {
      if (!unit) throw new Error("Selecione um CEO.");
      return pecJson<Report>("saude-bucal/ceo", new URLSearchParams({ cnes: unit.cnes, month }), signal);
    },
    enabled: Boolean(unit), retry: false,
  });
  const lines = useMemo(() => productionLines(report.data?.rows ?? []), [report.data]);
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const visible = term ? lines.filter(line =>
    [line.code, line.name, line.cbo, line.cboName].some(value => value?.toLocaleLowerCase("pt-BR").includes(term))) : lines;
  function update(key: "cnes" | "competencia" | "tipo", value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === "cnes") next.delete("ine");
    setParams(next);
  }
  const rows = report.data?.rows;
  const exportButton = view === "producao" && report.data && rows && rows.length > 0
    ? <Button type="button" variant="outline" disabled={visible.length === 0} onClick={() => exportProduction(report.data!, month, visible)}>
      <Download aria-hidden="true" className="size-4" />Exportar CSV
    </Button> : undefined;
  return <section className="bg-background px-4 py-6 sm:px-8">
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader back={{ to: feedbackScopedHref("/feedback/saude-bucal", params), label: "Voltar para Saúde Bucal" }} icon={Stethoscope} title="CEO"
        note="Produção do Centro de Especialidades Odontológicas registrada no PEC e comparação com a produção mínima mensal."
        actions={exportButton} />
      {units.isPending && <StatsRowSkeleton count={3} label="Carregando centros de especialidades…" />}
      {units.error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{units.error.message}</p>}
      {units.isSuccess && !unit && <p role="status">Nenhum centro de especialidade com cirurgião-dentista lotado está disponível no seu escopo do PEC local.</p>}
      {unit && <Card><CardContent className="grid gap-4 p-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">Unidade de Saúde
          <select className={selectClass} value={unit.cnes} onChange={event => update("cnes", event.target.value)}>
            {units.data?.map(item => <option key={item.cnes} value={item.cnes}>{item.name}</option>)}
          </select>
        </label>
        <CompetenceSelect value={month} min={firstApsCompetence} max={current} onChange={value => update("competencia", value)} />
        {view === "meta" ? <label className="flex flex-col gap-1.5 text-sm font-medium">Tipo de CEO
          <select className={selectClass} value={type} onChange={event => update("tipo", event.target.value)}>
            {ceoTypes.map(item => <option key={item} value={item}>Tipo {item}</option>)}
          </select>
        </label> : view === "producao" ? <label className="flex flex-col gap-1.5 text-sm font-medium">Pesquisar
          <Input type="search" value={search} placeholder="Procedimento, SIGTAP ou CBO" onChange={event => setSearch(event.target.value)} />
        </label> : null}
      </CardContent></Card>}
      {unit && <Tabs value={view} onValueChange={value => setView(value as View)} className="space-y-3">
        <TabsList aria-label="Exibição do CEO" className="h-auto w-full flex-wrap justify-start sm:w-auto">
          {Object.entries(tabs).map(([key, label]) => <TabsTrigger value={key} key={key} className="min-h-11 sm:min-h-8">{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value={view}>
          {report.isPending && <TableSkeleton rows={8} columns={4} label="Consultando produção…" />}
          {report.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-text">
            <XCircle aria-hidden="true" className="size-4 shrink-0" />{report.error.message}
            <Button type="button" variant="outline" className="min-h-11 text-foreground sm:min-h-9" onClick={() => void report.refetch()}>Tentar novamente</Button>
          </div>}
          {rows && <Card><CardContent className="space-y-3 p-4">
            {rows.length === 0 ? <p role="status">Nenhum procedimento registrado no CEO na competência.</p>
              : view === "producao" ? <>
                <p className="max-w-[75ch] text-sm text-muted-foreground">Fichas de atendimento odontológico e de procedimentos do estabelecimento. A quantidade odontológica usa o valor da ficha. A exportação traz as linhas da pesquisa atual.</p>
                <ProductionTable lines={visible} />
                {visible.length === 0 && <p role="status">Nenhum procedimento corresponde à pesquisa.</p>}
              </> : view === "meta" ? <GoalTable rows={rows} type={type} /> : <ProfessionalTable rows={rows} />}
            <p className="text-xs text-muted-foreground">Metas e listas de procedimentos: <a className="text-primary underline underline-offset-4" href={ceoSource.url} target="_blank" rel="noreferrer">{ceoSource.document}</a>.</p>
          </CardContent></Card>}
        </TabsContent>
      </Tabs>}
    </div>
  </section>;
}
