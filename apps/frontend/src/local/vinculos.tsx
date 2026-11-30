import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Eye, FileCheck2, FileWarning,
  House, Info, MapPin, MinusCircle, Search, Stethoscope, UserRound, Users, XCircle,
} from "lucide-react";
import { INDICATOR_NAMES, type IndicatorCode } from "@shared/aps-indicators";
import type { NominalPracticeItem, PracticeStatus } from "@shared/indicator-practices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { loadCvatPublic } from "../../../backend/local/analytics/cvat-public";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { ScrollCue } from "@/components/indicators/ScrollCue";
import { CareRowDetail } from "./care-row-detail";
import { formatPecNumber, pecJson, type NominalPage, type PecResult } from "./pec";

/** Linha da lista nominal do CVAT, como o servidor devolve em /api/local/contributions. */
type NominalRowItem = {
  person?: string;
  name: string;
  numerator?: number;
  denominator?: number;
  birthDate?: string | null;
  motherName?: string | null;
  microArea?: string | null;
  priorityAge?: boolean;
  practices?: NominalPracticeItem[];
  individualDate?: string | null;
  householdDate?: string | null;
  individualCurrent?: boolean;
  householdCurrent?: boolean;
  contactsCount?: number | null;
  lastContactDate?: string | null;
  hasCareContact?: boolean | null;
};
type NominalResult = Omit<NominalPage, "rows"> & { rows: NominalRowItem[]; hasNextPage?: boolean };
type Contribution = "counted" | "pending";
/** Dez linhas por página mantêm a lista inteira visível sem rolar muito. */
const PAGE_SIZE = 10;
type QuickFilter = "all" | Contribution;

const formatDateBr = (iso: string | null | undefined) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "—";

const formatMicroArea = (area: string | null | undefined) =>
  !area ? "—" : area === "FA" ? "Fora de área" : area === "unknown" ? "Microárea não informada" : `MA ${area}`;

function computeAge(birthIso: string | null | undefined, competenceMonth: string) {
  if (!birthIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthIso) || !/^\d{4}-\d{2}$/.test(competenceMonth)) return null;
  const [by, bm, bd] = birthIso.split("-").map(Number);
  const cy = Number(competenceMonth.slice(0, 4));
  const cm = Number(competenceMonth.slice(5, 7));
  const endDay = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  let age = cy - by;
  if (cm < bm || (cm === bm && endDay < bd)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

const READY = (result: PecResult | undefined) => (result?.status === "READY" ? result : undefined);

/** Anel de progresso em SVG puro: leve, acessível e sem biblioteca gráfica. */
export function IndicatorRing({ value, size = 56, label }: { value: number | null; size?: number; label: string }) {
  const stroke = Math.max(4, Math.round(size / 12));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const tone = value === null ? "text-muted-foreground" : pct >= 75 ? "text-status-ok-text" : pct >= 50 ? "text-primary" : "text-status-warn-text";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
      aria-label={`${label}: ${value === null ? "sem dados" : `${formatPecNumber.format(value)}%`}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} stroke="currentColor" className="text-muted" />
      {value !== null && (
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} stroke="currentColor" strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} className={tone} />
      )}
      <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle"
        className="fill-foreground text-xs font-bold tabular-nums">
        {value === null ? "—" : `${formatPecNumber.format(Math.round(value))}%`}
      </text>
    </svg>
  );
}

const cvatIcons: Partial<Record<IndicatorCode, typeof Users>> = {
  CVAT1: UserRound, CVAT2: FileCheck2, CVAT3: ClipboardCheck, CVAT4: Stethoscope, CVAT6: CheckCircle2,
};

/** Cartão compacto de um indicador CVAT: código, nome e percentual real em anel. */
export function CvatIndicatorCard({ code, result, href }: { code: IndicatorCode; result?: PecResult; href?: string | null }) {
  const ready = READY(result);
  const Icon = cvatIcons[code] ?? Users;
  const body = (
    <div className="flex h-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors hover:border-primary/40">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary" aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{code}</p>
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground" title={INDICATOR_NAMES[code]}>{INDICATOR_NAMES[code]}</p>
      </div>
      <IndicatorRing value={ready?.unit === "percent" ? ready.value : null} label={INDICATOR_NAMES[code]} />
    </div>
  );
  return href ? <Link to={href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body;
}

/** Linha com os quatro indicadores principais do vínculo, lado a lado no desktop. */
export function CvatIndicatorRow({ items }: { items: { code: IndicatorCode; result?: PecResult; href?: string | null }[] }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {items.map(item => <CvatIndicatorCard key={item.code} {...item} />)}
    </div>
  );
}

function QuickStat({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-primary" aria-hidden="true"><Icon className="size-4" /></span>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-base font-bold leading-tight tabular-nums text-foreground" title={hint}>{value}</p>
      </div>
    </div>
  );
}

/** Resumo operacional do critério escolhido, só com números que o backend devolve. */
export function QuickSummary({ result, teamLabel }: { result?: PecResult; teamLabel?: string }) {
  const ready = READY(result);
  const denominator = ready && ready.unit === "percent" ? ready.denominator : null;
  const numerator = ready && ready.unit === "percent" ? ready.numerator : null;
  const pending = denominator !== null && numerator !== null ? denominator - numerator : null;
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <QuickStat icon={Users} label="Pessoas no recorte" value={denominator === null ? "—" : formatPecNumber.format(denominator)} hint={teamLabel} />
      <QuickStat icon={CheckCircle2} label="Critério atendido" value={numerator === null ? "—" : formatPecNumber.format(numerator)} />
      <QuickStat icon={AlertTriangle} label="Pendentes" value={pending === null ? "—" : formatPecNumber.format(pending)} />
      <QuickStat icon={ClipboardCheck} label="Cobertura" value={ready ? `${formatPecNumber.format(ready.value)}%` : "—"} />
    </div>
  );
}

const quickFilters: { value: QuickFilter; label: string; icon: typeof Users }[] = [
  { value: "all", label: "Todos", icon: Users },
  { value: "pending", label: "Pendentes", icon: AlertTriangle },
  { value: "counted", label: "Atendidos", icon: CheckCircle2 },
];

/** Filtros rápidos da lista nominal; não desmontam a página, só recarregam a tabela. */
export function NominalQuickFilters({ value, onChange, counts }: {
  value: QuickFilter; onChange: (next: QuickFilter) => void; counts: Record<QuickFilter, number | null>;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar acompanhamento nominal">
      {quickFilters.map(item => {
        const active = value === item.value;
        const Icon = item.icon;
        const count = counts[item.value];
        return (
          <button key={item.value} type="button" onClick={() => onChange(item.value)} aria-pressed={active}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground hover:border-primary/40"}`}>
            <Icon className="size-3.5" aria-hidden="true" />
            {item.label}
            <span className={`tabular-nums ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{count === null ? "—" : formatPecNumber.format(count)}</span>
          </button>
        );
      })}
    </div>
  );
}

const practiceIcon: Record<PracticeStatus, typeof CheckCircle2> = {
  met: CheckCircle2, incomplete: AlertTriangle, pending: XCircle, not_applicable: MinusCircle,
};
const practiceTone: Record<PracticeStatus, string> = {
  met: "text-status-ok-text", incomplete: "text-status-warn-text", pending: "text-destructive-text", not_applicable: "text-muted-foreground",
};
const practiceLabel: Record<PracticeStatus, string> = {
  met: "Atendido", incomplete: "Parcial", pending: "Pendente", not_applicable: "Não se aplica",
};

/** Matriz compacta de boas práticas: um ícone por prática, com estado e nome no title. */
export function PracticeStatusMatrix({ practices }: { practices: NominalPracticeItem[] }) {
  const visible = practices.filter(item => item.status !== "not_applicable");
  if (!visible.length) return <span className="text-xs text-muted-foreground">—</span>;
  const pending = visible.filter(item => item.status === "pending" || item.status === "incomplete").length;
  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {visible.map(item => {
          const Icon = practiceIcon[item.status];
          return (
            <span key={item.id} className={`inline-flex items-center gap-1 rounded-md border bg-card px-1 py-0.5 text-xs ${practiceTone[item.status]}`}
              title={`${item.label}: ${practiceLabel[item.status]}`} aria-label={`${item.label}: ${practiceLabel[item.status]}`}>
              <Icon className="size-3.5" aria-hidden="true" />
              <span className="font-semibold text-foreground">{item.id}</span>
            </span>
          );
        })}
      </div>
      {pending > 0 && <span className="text-xs font-semibold tabular-nums text-destructive-text">{pending} pend.</span>}
    </div>
  );
}

function StatusChip({ numerator, denominator }: { numerator?: number; denominator?: number }) {
  const num = numerator ?? 0;
  const den = denominator ?? 0;
  const complete = den > 0 && num >= den;
  const partial = den > 0 && num > 0 && num < den;
  const Icon = complete ? CheckCircle2 : partial ? AlertTriangle : XCircle;
  const iconTone = complete ? "text-status-ok-text" : partial ? "text-status-warn-text" : "text-destructive-text";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <Icon className={`size-3.5 ${iconTone}`} aria-hidden="true" />
      <span className="text-foreground">{complete ? "Completo" : partial ? "Parcial" : den === 0 ? "Sem critério" : "Pendente"}</span>
      <span className="tabular-nums">{num}/{den}</span>
    </span>
  );
}

function StateIcon({ ok, Icon, label }: { ok: boolean | null | undefined; Icon: typeof FileCheck2; label: string }) {
  const IconFinal = ok === null || ok === undefined ? Info : ok ? Icon : FileWarning;
  const dot = ok === null || ok === undefined ? "bg-muted-foreground/50" : ok ? "bg-status-ok" : "bg-status-danger";
  const text = ok === null || ok === undefined ? `${label}: indisponível` : `${label}: ${ok ? "em dia" : "pendente"}`;
  return (
    <span className="inline-flex items-center gap-1" title={text} aria-label={text}>
      <IconFinal className="size-4 text-muted-foreground" aria-hidden="true" />
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
    </span>
  );
}

/** Detalhe individual em drawer lateral: tudo que saiu da tabela resumida. */
function PersonDrawer({ open, onOpenChange, row, code, team, month }: {
  open: boolean; onOpenChange: (next: boolean) => void; row?: NominalRowItem; code: string; team: PecTeam; month: string;
}) {
  if (!row) return null;
  const age = computeAge(row.birthDate, month);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><UserRound className="size-5 text-primary" aria-hidden="true" />{row.name}</SheetTitle>
          <SheetDescription>
            {[age !== null ? `${age} anos` : null, formatMicroArea(row.microArea), team.name].filter(Boolean).join(" · ")}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip numerator={row.numerator} denominator={row.denominator} />
            {row.motherName && <span className="text-xs text-muted-foreground">Mãe: {row.motherName}</span>}
          </div>
          <section className="space-y-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cadastro</h3>
            <p className="flex items-center gap-2"><FileCheck2 className="size-4 text-primary" aria-hidden="true" />Cadastro individual: {formatDateBr(row.individualDate)} {row.individualCurrent ? "(atualizado)" : row.individualDate ? "(desatualizado)" : ""}</p>
            <p className="flex items-center gap-2"><House className="size-4 text-primary" aria-hidden="true" />Cadastro domiciliar: {formatDateBr(row.householdDate)} {row.householdCurrent ? "(atualizado)" : row.householdDate ? "(desatualizado)" : ""}</p>
          </section>
          <section className="space-y-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Acompanhamento</h3>
            <p className="flex items-center gap-2"><ClipboardCheck className="size-4 text-primary" aria-hidden="true" />Contatos nos últimos 12 meses: {row.contactsCount ?? "—"}</p>
            <p className="flex items-center gap-2"><Stethoscope className="size-4 text-primary" aria-hidden="true" />Contato assistencial: {row.hasCareContact === null || row.hasCareContact === undefined ? "indisponível" : row.hasCareContact ? "sim" : "não"}</p>
            <p className="flex items-center gap-2"><Info className="size-4 text-primary" aria-hidden="true" />Último contato: {formatDateBr(row.lastContactDate)}</p>
          </section>
          <section aria-label="Boas práticas, orientação e tarefa para o ACS" className="@container rounded-xl border bg-muted/30">
            <CareRowDetail id={`vinculos-${row.person ?? row.name}`} code={code} row={row} team={team} month={month} />
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Tabela nominal compacta: identidade, cadastro, acompanhamento, práticas, situação e ação. */
export function NominalCompactTable({ team, month, code, contribution, page, onPageChange, search, onSearch }: {
  team: PecTeam; month: string; code: string; contribution?: Contribution; page: number;
  onPageChange: (next: number) => void; search: string; onSearch: (next: string) => void;
}) {
  const [selected, setSelected] = useState<NominalRowItem | undefined>();
  const query = useQuery({
    queryKey: ["vinculos-nominal", team.cnes, team.ine, month, code, contribution ?? "all", page],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine, month, page: String(page), code, pageSize: String(PAGE_SIZE) });
      if (contribution) params.set("contribution", contribution);
      return pecJson<NominalResult>("contributions", params, signal);
    },
    retry: false, staleTime: 60_000, placeholderData: previous => previous,
  });
  const rows = query.data?.rows ?? [];
  // As boas práticas A–D existem nas linhas de cuidado (C2–C7); nos CVAT a coluna ficaria vazia.
  const showPractices = /^C[1-7]$/.test(code);
  return (
    <section className="space-y-3 rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Users className="size-4 text-primary" aria-hidden="true" />Acompanhamento nominal</h2>
        <label className="relative">
          <span className="sr-only">Buscar pessoa</span>
          <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={search} onChange={event => { onSearch(event.target.value); onPageChange(1); }} placeholder="Buscar pessoa" className="h-9 w-56 pl-8" />
        </label>
      </header>
      <ScrollCue fade={false}>
        <Table aria-label="Acompanhamento nominal do vínculo">
          <TableHeader><TableRow>
            <TableHead>Pessoa</TableHead><TableHead>Cadastro</TableHead><TableHead>Acompanhamento</TableHead>
            {showPractices && <TableHead>Boas práticas</TableHead>}<TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {query.isPending ? Array.from({ length: 8 }).map((_, index) => (
              <TableRow key={index}>{Array.from({ length: showPractices ? 6 : 5 }).map((__, cell) => <TableCell key={cell}><Skeleton className="h-5 w-full" /></TableCell>)}</TableRow>
            )) : rows.length === 0 ? (
              <TableRow><TableCell colSpan={showPractices ? 6 : 5} className="py-6 text-center text-sm text-muted-foreground">Nenhuma pessoa no recorte selecionado.</TableCell></TableRow>
            ) : rows.map(row => {
              const age = computeAge(row.birthDate, month);
              return (
                <TableRow key={row.person ?? row.name} className="hover:bg-muted/40">
                  <TableCell className="min-w-[220px]">
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-primary" aria-hidden="true"><UserRound className="size-4" /></span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{row.name}</p>
                        <p className="text-xs text-muted-foreground">{[age !== null ? `${age} anos` : null, formatMicroArea(row.microArea)].filter(Boolean).join(" · ")}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><div className="flex items-center gap-1.5"><StateIcon ok={row.individualCurrent} Icon={FileCheck2} label="Cadastro individual" /><StateIcon ok={row.householdCurrent} Icon={House} label="Cadastro domiciliar" /></div></TableCell>
                  <TableCell><div className="flex items-center gap-1.5">
                    <StateIcon ok={row.contactsCount === null || row.contactsCount === undefined ? null : row.contactsCount >= 2} Icon={ClipboardCheck} label="Dois contatos em 12 meses" />
                    <StateIcon ok={row.hasCareContact} Icon={Stethoscope} label="Contato assistencial" />
                  </div></TableCell>
                  {showPractices && <TableCell><PracticeStatusMatrix practices={row.practices ?? []} /></TableCell>}
                  <TableCell><StatusChip numerator={row.numerator} denominator={row.denominator} /></TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" className="size-8 p-0" aria-label={`Ver detalhes de ${row.name}`} title="Ver detalhes" onClick={() => setSelected(row)}>
                      <Eye className="size-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ScrollCue>
      <footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
        <span>Página {query.data?.page ?? page}{query.isFetching ? " · atualizando…" : ""}</span>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="size-8 p-0" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Página anterior"><ChevronLeft className="size-4" aria-hidden="true" /></Button>
          <Button variant="outline" size="sm" className="size-8 p-0" disabled={!query.data?.hasNextPage} onClick={() => onPageChange(page + 1)} aria-label="Próxima página"><ChevronRight className="size-4" aria-hidden="true" /></Button>
        </div>
      </footer>
      {query.error && <p role="alert" className="px-3 pb-2 text-xs text-destructive-text">{(query.error as Error).message}</p>}
      <PersonDrawer open={Boolean(selected)} onOpenChange={next => { if (!next) setSelected(undefined); }} row={selected} code={code} team={team} month={month} />
    </section>
  );
}

type PublicCvat = Awaited<ReturnType<typeof loadCvatPublic>>;
const dimensionNames = { final: "Classificação final", cadastro: "Cadastro", acompanhamento: "Acompanhamento" } as const;

/** Classificação do território em uma faixa compacta, com a tabela municipal sob demanda. */
export function TerritoryClassification({ publication, cadastro, acompanhamento, score }: {
  publication?: PublicCvat; cadastro?: PecResult; acompanhamento?: PecResult; score?: PecResult;
}) {
  const rows = publication?.rows ?? [];
  const cadastroReady = READY(cadastro);
  const acompanhamentoReady = READY(acompanhamento);
  const scoreReady = READY(score);
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-4 px-3 py-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-primary" aria-hidden="true"><MapPin className="size-4" /></span>
        <h2 className="text-sm font-semibold text-foreground">Classificação do território</h2>
        <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs">
          <div><dt className="text-muted-foreground">Cadastro (CVAT3)</dt><dd className="text-sm font-bold tabular-nums text-foreground">{cadastroReady ? `${formatPecNumber.format(cadastroReady.value)}%` : "—"}</dd></div>
          <div><dt className="text-muted-foreground">Acompanhamento (CVAT4)</dt><dd className="text-sm font-bold tabular-nums text-foreground">{acompanhamentoReady ? `${formatPecNumber.format(acompanhamentoReady.value)}%` : "—"}</dd></div>
          <div><dt className="text-muted-foreground">Escore (CVAT6)</dt><dd className="text-sm font-bold tabular-nums text-foreground">{scoreReady ? formatPecNumber.format(scoreReady.value) : "—"}</dd></div>
        </dl>
        {publication && (
          <details className="ml-auto text-xs">
            <summary className="cursor-pointer font-medium text-primary">Ver distribuição municipal</summary>
            <div className="mt-2 space-y-2">
              {rows.length ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Resultado</TableHead><TableHead className="text-right">Regular</TableHead><TableHead className="text-right">Suficiente</TableHead><TableHead className="text-right">Bom</TableHead><TableHead className="text-right">Ótimo</TableHead></TableRow></TableHeader>
                  <TableBody>{rows.map(row => (
                    <TableRow key={row.dimension}><TableCell>{dimensionNames[row.dimension]}</TableCell>
                      {[row.regular, row.suficiente, row.bom, row.ótimo].map((value, index) => <TableCell key={index} className="text-right tabular-nums">{value === null ? "—" : formatPecNumber.format(value)}</TableCell>)}
                    </TableRow>
                  ))}</TableBody>
                </Table>
              ) : <p className="text-muted-foreground">Nenhuma distribuição municipal importada para este quadrimestre.</p>}
              <a className="text-primary underline underline-offset-4" href={publication.source} target="_blank" rel="noreferrer">Consultar publicação do Siaps</a>
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

/** Legenda compacta dos estados usados na tabela. */
export function PracticeLegend() {
  return (
    <details className="text-xs">
      <summary className="flex cursor-pointer items-center gap-1 font-medium text-primary"><Info className="size-3.5" aria-hidden="true" />Legenda</summary>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <li className="flex items-center gap-1"><CheckCircle2 className="size-3.5 text-status-ok-text" aria-hidden="true" />Atendido</li>
        <li className="flex items-center gap-1"><AlertTriangle className="size-3.5 text-status-warn-text" aria-hidden="true" />Parcial</li>
        <li className="flex items-center gap-1"><XCircle className="size-3.5 text-destructive-text" aria-hidden="true" />Pendente</li>
        <li className="flex items-center gap-1"><MinusCircle className="size-3.5 text-muted-foreground" aria-hidden="true" />Não se aplica</li>
        <li className="flex items-center gap-1"><Info className="size-3.5 text-muted-foreground" aria-hidden="true" />Indisponível</li>
      </ul>
    </details>
  );
}
