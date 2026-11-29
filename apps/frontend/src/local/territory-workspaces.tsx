import { useId, useState, type ReactNode } from "react";
import { shiftApsCompetence } from "@shared/aps-competence";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, Download, Filter, HelpCircle, MapPin, XCircle, type LucideIcon } from "lucide-react";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { loadCitizenVisits } from "../../../backend/local/territory-cohort";
import type { loadCohortDetail, loadFollowScore, loadFollowUp } from "../../../backend/local/territory-follow-up";
import type { loadFamilyVisits } from "../../../backend/local/territory-families";
import { GeographicGrid } from "./geographic-grid";
import { formatPecNumber, pecJson, usePecPanel, usePecScope } from "./pec";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { SectionSkeleton, StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import {
  ErrorBlock, formatCompetence, ModuleFrame, ModuleNotice, MoreFilters, pinnedCell, StatusPill, TableScroll, toneText, touchIcon,
  touchTarget, type Tone,
} from "./modules-ui";

type Visits = Awaited<ReturnType<typeof loadCitizenVisits>>;
type FollowUp = Awaited<ReturnType<typeof loadFollowUp>>;
type Citizen = Visits["rows"][number] | FollowUp["rows"][number];
type Detail = Awaited<ReturnType<typeof loadCohortDetail>>;
type Scope = { cnes: string; ine: string; month: string };
type Mode = "visits" | "follow-up";
type Sort = "name" | "birth" | "age" | "mother" | "area" | "recent" | "ci";
type Fields = {
  area: string; search: string; day: string; window: string; outcome: string; recency: string; cbo: string;
  professional: string; group: string; status: string; segment: string;
};

const initialFields: Fields = { area: "", search: "", day: "", window: "five", outcome: "", recency: "all", cbo: "",
  professional: "", group: "all", status: "all", segment: "all" };
const statuses = { "1": "Realizada", "2": "Recusada", "3": "Ausente", unknown: "Não informado" };
const categories: Record<string, string> = {
  medicine: "Medicina", nursing: "Enfermagem", odonto: "Odonto", emulti: "eMulti", vaccine: "Vacina",
  procedure: "Procedimento", collective: "Coletivo", food: "Alimentar", visit: "Visita", individual: "Outros atendimentos individuais",
};
const recencies = { all: "Todas", recent: "Até 30 dias", over30: "Mais de 30 dias na janela",
  outside: "Realizada fora da janela", unrecorded: "Sem realizada na janela", unsuccessful: "Última tentativa frustrada" };
const followStatuses = { all: "Todas", tracked: "Acompanhado", pending: "Pendente",
  "no-practice": "Sem prática de cuidado na janela", "ci-outdated": "CI ausente ou desatualizado" };
const groups = { all: "Todos", benefit: "PBF ou BPC declarado", older: "Pessoa idosa · 60 anos ou mais", children: "Crianças · menos de 5 anos" };
const segments = { all:"Geral",pregnancy:"Gestantes",hypertension:"Hipertensão",diabetes:"Diabetes",children:"Crianças até 5 anos",older:"Idosos" };
const format = (n: number) => formatPecNumber.format(n);
const dayLabel = (date: string | null) => date ? date.split("-").reverse().join("/") : "Sem registro";
const areaLabel = (area: string | null) => area && area !== "unknown" ? area : "Não informada";
const areaChoiceLabel = (area: string) => area === "unknown" ? "Não informada" : `MA ${area}`;
const outcomeLabel = (outcome: string | null) => outcome ? statuses[outcome as keyof typeof statuses] : "Sem tentativa";
const ratio = (n: number, d: number) => d ? format(100 * n / d) + "%" : "Não aplicável";
/** Cabeçalhos com o mesmo peso (antes só "Situação" saía em negrito) e padding igual ao dos botões de ordenação. */
const headCell = "px-3 py-2 text-left text-sm font-medium text-muted-foreground";
const pinnedHead = "max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-muted max-md:shadow-[inset_-1px_0_0_var(--color-border)]";
const selectClass = "h-9 min-w-0 rounded-md border border-input bg-background px-2 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Mesmo desfecho, mesma leitura em todas as telas de ACS: realizada ok, ausente atenção, recusada pendente, sem informação neutra. */
function outcomeTone(outcome: string | null): Tone {
  if (outcome === "1") return "ok";
  if (outcome === "3") return "warn";
  if (outcome === "2") return "danger";
  return "neutral";
}
const outcomeIcons: Record<string, LucideIcon> = { "2": XCircle, "3": Clock3 };

function OutcomePill({ outcome }: { outcome: string | null }) {
  const tone = outcomeTone(outcome);
  return <StatusPill tone={tone} icon={tone === "neutral" ? HelpCircle : undefined}>{outcomeLabel(outcome)}</StatusPill>;
}

/** Desfecho como informação secundária da linha: ícone e palavra, sem disputar o vermelho com a situação principal. */
function OutcomeTag({ outcome }: { outcome: string | null }) {
  return <StatusPill tone="neutral" icon={outcome ? outcomeIcons[outcome] ?? HelpCircle : HelpCircle}>Tentativa: {outcomeLabel(outcome)}</StatusPill>;
}

/** Dado ausente na célula: traço em tinta muda, com o significado para leitor de tela e ao passar o mouse. */
function Missing({ label }: { label: string }) {
  return <span className="text-muted-foreground" title={label}><span aria-hidden="true">—</span><span className="sr-only">{label}</span></span>;
}

/** Uma única marcação de cadastro por linha; a lista completa fica no detalhe do cidadão. */
function IssuesPill({ issues }: { issues: string[] }) {
  if (!issues.length) return null;
  return <StatusPill tone="attention">
    Inconsistência cadastral{issues.length > 1 && ` (${issues.length})`}<span className="sr-only">: {issues.join("; ")}</span>
  </StatusPill>;
}

function coveragePercent(numerator: number, denominator: number) {
  return denominator > 0 ? Math.min(100, Math.round((1000 * numerator) / denominator) / 10) : 0;
}

function coverageTone(pct: number, denominator: number): Tone {
  if (!denominator) return "neutral";
  if (pct >= 80) return "ok";
  if (pct >= 50) return "warn";
  return "danger";
}

const barColors: Record<Tone, string> = {
  ok: "bg-status-ok", warn: "bg-status-warn", danger: "bg-status-danger", attention: "bg-status-warn", neutral: "bg-muted-foreground/40",
};

function detectInconsistencies(row: Citizen): string[] {
  const issues: string[] = [];
  if (!row.name) issues.push("Sem nome na fonte");
  if (!row.birth) issues.push("Sem nascimento");
  if (!row.mother) issues.push("Sem mãe");
  if (!row.area || row.area === "unknown") issues.push("MA não informada");
  else if (row.area === "FA") issues.push("Fora de área (FA)");
  if ("eventArea" in row && row.eventArea && row.area && row.eventArea !== "unknown" && row.area !== "unknown" && row.eventArea !== row.area) {
    issues.push(`MA evento (${row.eventArea}) ≠ cadastro (${row.area})`);
  }
  return issues;
}

/** Dias úteis (seg. a sex.) que restam na competência a partir de hoje; zero quando a competência já terminou. */
function workingDaysLeft(month: string) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return 0;
  const last = new Date(Date.UTC(year, monthNumber, 0));
  const first = `${month}-01`;
  const start = today.startsWith(`${month}-`) ? new Date(`${today}T00:00:00Z`) : today < first ? new Date(`${first}T00:00:00Z`) : null;
  if (!start) return 0;
  let count = 0;
  for (const cursor = start; cursor <= last; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

async function downloadWorkspace(resource: string, body: unknown, format: "pdf" | "xlsx") {
  const response = await workspaceRequest(`${resource}/${format}`,body);
  const href = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = href;
  link.download = response.headers.get("content-disposition")?.match(/filename="([a-z0-9.-]+)"/i)?.[1] ?? `relatorio.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href),1000);
}

async function workspaceRequest(resource: string, body: unknown, signal?: AbortSignal) {
  const result = await fetch(`/api/local/workspaces/${resource}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal,
  });
  if (result.status === 401) {
    window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    throw new Error("Sua sessão expirou.");
  }
  if (!result.ok) throw new Error((await result.json().catch(() => null))?.message ?? "Consulta temporariamente indisponível.");
  return result;
}

function Select({ label, value, choices, onChange, hint }: {
  label: string; value: string; choices: Record<string, string>; onChange: (value: string) => void; hint?: string;
}) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">{label}
    <select className={selectClass} value={value} onChange={event => onChange(event.target.value)}>
      {Object.entries(choices).map(([key, description]) => <option key={key} value={key}>{description}</option>)}
    </select>
    {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
  </label>;
}

/** Microáreas que a equipe já mostrou nesta tela (a primeira consulta, sem filtro, traz todas), mais a escolhida. */
function useAreaChoices(areas: string[] | undefined, current: string) {
  const [seen, setSeen] = useState<string[]>([]);
  const fresh = (areas ?? []).filter(area => !seen.includes(area));
  // Atualização durante a renderização, protegida pela condição: só acrescenta microáreas novas.
  if (fresh.length) setSeen([...seen, ...fresh].sort());
  const list = current && !seen.includes(current) && !fresh.includes(current) ? [...seen, current] : seen;
  return { "": "Todas", ...Object.fromEntries(list.map(area => [area, areaChoiceLabel(area)])) } as Record<string, string>;
}

function FactDetails({ mode, scope, row }: { mode: Mode; scope: Scope; row: Citizen }) {
  const query = useQuery({
    queryKey: ["pec-workspace-detail", mode, scope, row.citizen],
    queryFn: async ({ signal }) => (await workspaceRequest(`${mode}/detail`, { ...scope, citizen: row.citizen }, signal)).json() as Promise<Detail>,
    retry: false, refetchOnWindowFocus: false, gcTime: 0,
  });
  const detail = query.data;
  const issues = detectInconsistencies(row);
  const tile = "rounded-md border bg-card p-2.5";
  const term = "text-xs font-semibold text-muted-foreground";
  // Preso à largura visível do contêiner da tabela: a linha rola de lado, o detalhe quebra dentro da tela.
  return <div className="sticky left-3 max-w-[calc(100cqw-1.5rem)] space-y-3 rounded-lg bg-muted/60 p-4">
    {issues.length > 0 && (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-status-warn/60 bg-status-warn/15 px-3 py-2 text-xs">
        <AlertTriangle className="size-4 shrink-0 text-status-warn-text" aria-hidden="true" />
        <span className="font-semibold text-status-warn-text">Inconsistências identificadas:</span>
        {issues.map(issue => <StatusPill key={issue} tone="attention" icon={null}>{issue}</StatusPill>)}
      </div>
    )}
    {"attempt" in row && <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div className={tile}>
        <dt className={term}>Última tentativa registrada</dt>
        <dd className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums">{dayLabel(row.attempt)}</span>
          <OutcomePill outcome={row.outcome} />
        </dd>
      </div>
      <div className={tile}>
        <dt className={term}>Profissional da tentativa</dt>
        <dd className="mt-1">{row.worker ?? <StatusPill tone="attention">Sem registro</StatusPill>}</dd>
      </div>
      <div className={tile}>
        <dt className={term}>Microárea do evento</dt>
        <dd className="mt-1">
          {!row.eventArea || row.eventArea === "unknown"
            ? <StatusPill tone="attention">{areaLabel(row.eventArea)}</StatusPill>
            : <span className="tabular-nums">{areaLabel(row.eventArea)}</span>}
        </dd>
      </div>
      <div className={tile}>
        <dt className={term}>Última visita realizada</dt>
        <dd className="mt-1 flex flex-wrap items-center gap-1.5">
          <StatusPill tone={!row.last || !row.completed ? "danger" : row.days !== null && row.days > 30 ? "warn" : "ok"}>
            {dayLabel(row.last)}{row.days !== null && ` · ${row.days} dias`}
          </StatusPill>
        </dd>
      </div>
    </dl>}
    {query.isPending && <SectionSkeleton label="Consultando detalhes no PEC local…" />}
    {query.isError && <ErrorBlock title="Não foi possível carregar os detalhes do cidadão" error={query.error}
      retrying={query.isFetching} onRetry={() => void query.refetch()} />}
    {detail && <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-muted-foreground">Documentos:</span>
        <StatusPill tone={detail.cpf ? "neutral" : "attention"}>CPF: {detail.cpf ?? "Não informado"}</StatusPill>
        <StatusPill tone={detail.cns ? "neutral" : "attention"}>CNS: {detail.cns ?? "Não informado"}</StatusPill>
      </div>
      {detail.registration && <>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className={tile}>
            <dt className={term}>CI</dt>
            <dd className="mt-1"><StatusPill tone={detail.registration.ci ? "ok" : "danger"}>{dayLabel(detail.registration.ci)}</StatusPill></dd>
          </div>
          <div className={tile}>
            <dt className={term}>CDT</dt>
            <dd className="mt-1"><StatusPill tone={detail.registration.cdt ? "ok" : "warn"}>{dayLabel(detail.registration.cdt)}</StatusPill></dd>
          </div>
          <div className={tile}>
            <dt className={term}>Profissional cadastrador</dt>
            <dd className="mt-1">{detail.registration.worker ?? <StatusPill tone="attention">Sem registro</StatusPill>}</dd>
          </div>
          <div className={tile}>
            <dt className={term}>Vulnerabilidade declarada</dt>
            <dd className="mt-1">
              <StatusPill tone={detail.registration.benefit ? "warn" : "neutral"}>
                {detail.registration.benefit ? "PBF ou BPC em CI" : "Benefício sem confirmação nesta fonte"}
              </StatusPill>
            </dd>
          </div>
        </dl>
        <details className="rounded-md border bg-card p-3 text-sm">
          <summary className="cursor-pointer font-medium">Campos verificados no CI e no CDT</summary>
          <p className="my-2 text-muted-foreground">Preenchimento dos campos abaixo. Atualização em 24 meses e validade no Siaps exigem outras verificações.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["CI", detail.registration.ciFields], ["CDT", detail.registration.cdtFields]] as const).map(([label, fields]) =>
              <section key={label}><h3 className="mb-1 font-semibold">{label}</h3>{fields ? <ul className="space-y-1">
                {Object.entries(fields).map(([field, present]) => (
                  <li key={field} className="flex items-center justify-between gap-2">
                    <span>{field}</span>
                    <StatusPill tone={present ? "ok" : "danger"}>{present ? "Preenchido" : "Ausente"}</StatusPill>
                  </li>
                ))}
              </ul> : <StatusPill tone="danger">Ficha sem registro aplicável</StatusPill>}</section>)}
          </div>
        </details>
      </>}
      {!detail.history && <p className="text-sm text-muted-foreground">A consulta assistencial exige autorização de acompanhamento no PEC.</p>}
      {detail.history && <section className="space-y-2">
        <h3 className="font-semibold">Registros assistenciais</h3>
        <p className="text-sm text-muted-foreground">Contagem local elegível de {dayLabel(detail.period.start)} até {dayLabel(detail.period.asOf)}. A última ocorrência pode estar fora da janela.</p>
        {Object.entries(categories).map(([category, label]) => {
          const item = detail.history.find(row => row.category === category);
          const count = item?.eligible ?? 0;
          return <details key={category} className="rounded-md border bg-card p-2 text-sm">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-medium">
              <span>{label} · <span className="tabular-nums">{item ? dayLabel(item.last) : "Sem registro"}</span></span>
              <StatusPill tone={count > 0 ? "ok" : item ? "warn" : "neutral"}>{count} elegíveis</StatusPill>
            </summary>
            {item ? <div className="mt-2 overflow-auto"><table className="w-full min-w-[36rem] text-left [&_td]:p-2 [&_td]:tabular-nums [&_th]:p-2 [&_th]:font-medium">
              <thead><tr><th>Número</th><th>Data</th><th>INE</th><th>CBO</th><th>Tipo de ficha</th><th>Na regra local</th></tr></thead>
              <tbody>{item.records.map(record => <tr key={record.id} className="border-t">
                <td>{record.item ?? record.id}</td><td>{dayLabel(record.day)}</td><td>{record.ine}</td>
                <td>{[record.cbo, record.occupation].filter(Boolean).join(" · ") || "Sem registro"}</td><td>{record.fiche ?? "Sem descrição"}</td>
                <td>
                  <StatusPill tone={record.eligible ? "ok" : record.day < detail.period.start ? "neutral" : "warn"}>
                    {record.eligible ? (record.practice ? "Prática de cuidado" : "Procedimento") : record.day < detail.period.start ? "Fora da janela" : "Não elegível"}
                  </StatusPill>
                </td>
              </tr>)}</tbody>
            </table></div> : <p className="p-2 text-muted-foreground">Nenhum registro disponível no escopo assistencial.</p>}
          </details>;
        })}
      </section>}
    </>}
  </div>;
}

function Legend() {
  return <div role="group" aria-label="Legenda de situação e inconsistências"
    className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
    <span className="font-semibold text-foreground">Legenda:</span>
    <StatusPill tone="ok">Em dia (≤ 30 dias)</StatusPill>
    <StatusPill tone="warn">Atenção (&gt; 30 dias / ausência)</StatusPill>
    <StatusPill tone="danger">Pendente / Sem realizada</StatusPill>
    <StatusPill tone="attention">Inconsistência cadastral</StatusPill>
  </div>;
}

function PersonTable({ data, mode, scope, sort, descending, onSort, extra }: {
  data: Visits | FollowUp; mode: Mode; scope: Scope; sort: Sort; descending: boolean; onSort: (key: Sort) => void; extra: boolean;
}) {
  const [expanded, setExpanded] = useState("");
  const id = useId();
  const head = (key: Sort, title: string, pinned = false) => <th key={key} scope="col" className={`text-left font-medium ${pinned ? pinnedHead : ""}`}
    aria-sort={sort === key ? (descending ? "descending" : "ascending") : undefined}>
    <Button variant="ghost" size="sm" className={touchTarget} onClick={() => onSort(key)}>{title}{sort === key && (descending ? " ↓" : " ↑")}</Button>
  </th>;
  if (!data.rows.length) return <p role="status" className="p-4">Nenhum cidadão corresponde aos filtros.</p>;
  const columns = 6 + (extra ? (mode === "visits" ? 3 : 2) : 0);
  return <div className="space-y-3">
    <Legend />
    {/* Nome (com o botão de detalhe) fica preso à esquerda no celular, e a Situação vem logo depois: decisão e ação à vista. */}
    <TableScroll label={mode === "visits" ? "Cidadãos e situação da visita" : "Cidadãos e situação do acompanhamento"}>
    <table className="w-full min-w-[680px] text-left text-sm [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top [&_td]:tabular-nums">
    <thead><tr className="border-b bg-muted">
      {head("name","Nome",true)}
      <th scope="col" className={headCell}>Situação</th>
      {head("birth","Nascimento")}{mode === "visits" && head("age","Idade")}{head("mother","Mãe")}
      {mode === "visits" ? head("area","MA") : <>{head("ci","CI")}{head("recent","Acompanhamento")}</>}
      {extra && (mode === "visits"
        ? <><th scope="col" className={headCell}>Última visita realizada</th><th scope="col" className={headCell}>Última tentativa</th><th scope="col" className={headCell}>Pendência</th></>
        : <><th scope="col" className={headCell}>MA</th><th scope="col" className={headCell}>Detalhe</th></>)}
    </tr></thead>
    {data.rows.map(row => {
      const open = expanded === row.citizen;
      const issues = detectInconsistencies(row);
      return <tbody key={row.citizen} className="border-b last:border-b-0">
        <tr>
          <td className={`${pinnedCell} min-w-[9.5rem] max-w-[12rem] font-medium md:max-w-none`}>
            <div className="flex items-start gap-1">
              <Button size="icon" variant="ghost" className={`-my-1 -ml-2 shrink-0 ${touchIcon}`} aria-label={`Detalhes de ${row.name ?? "cidadão"}`}
                aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setExpanded(open ? "" : row.citizen)}>
                <ChevronDown aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
              </Button>
              <span className="min-w-0 break-words pt-0.5">{row.name ?? <span className="font-normal text-muted-foreground">Sem nome na fonte</span>}</span>
            </div>
          </td>
          {"attempt" in row ? <>
            <td>
              <div className="flex flex-wrap items-center gap-1">
                {row.completed ? (
                  <StatusPill tone={row.days !== null && row.days > 30 ? "warn" : "ok"}>
                    {row.days !== null && row.days > 30 ? `Atenção (${row.days}d)` : "Em dia"}
                  </StatusPill>
                ) : (
                  <StatusPill tone="danger">{row.last ? "Fora da janela" : "Sem realizada"}</StatusPill>
                )}
                {row.outcome && row.outcome !== "1" && <OutcomeTag outcome={row.outcome} />}
                <IssuesPill issues={issues} />
              </div>
            </td>
            <td>{row.birth ? dayLabel(row.birth) : <Missing label="Sem nascimento" />}</td>
            <td>{row.age ?? <Missing label="Idade não informada" />}</td>
            <td>{row.mother ?? <Missing label="Mãe não informada" />}</td>
            <td>{row.area && row.area !== "unknown"
              ? row.area === "FA" ? <span title="Fora de área">FA</span> : row.area
              : <Missing label="Microárea não informada" />}</td>
            {extra && <>
              <td>{dayLabel(row.last)}{row.days !== null && ` · ${row.days} dias`}</td>
              <td>
                <div className="flex flex-wrap items-center gap-1">
                  <span>{dayLabel(row.attempt)}</span>
                  {row.outcome && <OutcomeTag outcome={row.outcome} />}
                </div>
              </td>
              <td>{row.completed ? "Realizada na janela" : row.last ? "Realizada fora da janela" : "Sem realizada registrada"}</td>
            </>}
          </> : <>
            <td>
              <div className="flex flex-wrap items-center gap-1">
                <StatusPill tone={row.tracked ? "ok" : row.practices === 0 ? "danger" : "warn"}>
                  {row.tracked ? "Acompanhado" : row.practices === 0 ? "Sem prática de cuidado" : "Falta um contato"}
                </StatusPill>
                <IssuesPill issues={issues} />
              </div>
            </td>
            <td>
              {row.birth ? dayLabel(row.birth) : <Missing label="Sem nascimento" />}
              {row.age !== null && ` · ${row.age} anos`}
            </td>
            <td>{row.mother ?? <Missing label="Mãe não informada" />}</td>
            <td>
              <div className="flex flex-wrap items-center gap-1">
                {row.ci ? <span>{dayLabel(row.ci)}</span> : <StatusPill tone="attention">Sem CI</StatusPill>}
                {row.ciFill !== null && row.ciFill < 100 && <StatusPill tone="attention">{row.ciFill}% de 4 campos</StatusPill>}
                {row.ciFill !== null && row.ciFill >= 100 && <span className="text-xs text-muted-foreground">{row.ciFill}% de 4 campos</span>}
                {row.ci && row.ciOld && <StatusPill tone="attention">Fora de 24 meses</StatusPill>}
              </div>
            </td>
            <td>
              {row.last
                ? <span>{dayLabel(row.last)}{row.lastType && ` · ${categories[row.lastType] ?? row.lastType}`}</span>
                : <span className="text-muted-foreground">Sem registro</span>}
            </td>
            {extra && <>
              <td>{row.area && row.area !== "unknown" ? row.area : <Missing label="Microárea não informada" />}</td>
              <td>{row.tracked ? "Acompanhado" : row.practices === 0 ? "Sem prática de cuidado" : "Falta um contato"}</td>
            </>}
          </>}
        </tr>
        {open && <tr className="bg-muted/30"><td id={id} colSpan={columns}><FactDetails mode={mode} scope={scope} row={row} /></td></tr>}
      </tbody>;
    })}
  </table></TableScroll></div>;
}

/** Contagem que abre a lista já filtrada pela microárea e pela recência correspondente. */
function CountLink({ count, label, onOpen }: { count: number; label: string; onOpen: () => void }) {
  if (!count) return <span className="tabular-nums">{format(count)}</span>;
  return <Button variant="link" aria-label={`${format(count)} ${label}: abrir a lista`}
    className="h-auto p-0 font-semibold tabular-nums text-primary underline underline-offset-4 pointer-coarse:min-h-11" onClick={onOpen}>
    {format(count)}
  </Button>;
}

function MethodNote({ children }: { children: ReactNode }) {
  return <details className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
    <summary className="cursor-pointer font-medium text-foreground">Como calculamos</summary>
    <div className="mt-2 max-w-[75ch] space-y-2">{children}</div>
  </details>;
}

function Results({ data, days, setDays, focusArea, closed }: {
  data: Visits; days: number; setDays: (value: number) => void; focusArea: (area: string, recency?: string) => void; closed: boolean;
}) {
  const hintId = useId();
  const kpis: Array<[string, number, Tone | null]> = [
    ["População vinculada", data.totals.population, null],
    ["Pessoas com ocorrência", data.totals.recorded, null],
    ["Pessoas com realizada", data.totals.completed, "ok"],
    ["Pessoas sem ocorrência", data.totals.noEvents, "danger"],
    ["Eventos", data.totals.events, null],
    ["Visitas realizadas", data.totals.completedEvents, "ok"],
    ["Ausências", data.totals.absent, "warn"],
    ["Recusas", data.totals.refused, "danger"],
  ];
  const validDays = days >= 1 && days <= 366;
  return <section aria-label="Resultado por microárea" className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
    {/* Totais sem borda própria dentro do painel: o ícone indica a situação, o número fica na cor do texto. */}
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
      {kpis.map(([title, count, tone]) => {
        const Icon = tone === "ok" ? CheckCircle2 : tone === "warn" ? Clock3 : tone === "danger" ? XCircle : undefined;
        return <div className="min-w-0 border-b pb-3" key={title}>
          <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {Icon && tone && <Icon className={`size-4 shrink-0 ${toneText[tone]}`} aria-hidden="true" />}{title}
          </dt>
          <dd className="mt-1 text-xl font-bold tabular-nums text-foreground">{format(count)}</dd>
        </div>;
      })}
    </dl>
    <div className="space-y-1.5">
      <label className="block max-w-64 space-y-1 text-sm font-medium">Dias de trabalho disponíveis
        <Input type="number" min="1" max="366" value={days || ""} aria-describedby={hintId}
          onChange={event => setDays(event.target.valueAsNumber || 0)} />
      </label>
      <div id={hintId} className="max-w-[75ch] space-y-1 text-sm text-muted-foreground">
        <p>A visitar/dia = pessoas sem visita realizada na janela ÷ dias de trabalho disponíveis, arredondando para cima.</p>
        <p>{validDays
          ? "Sugestão inicial: dias úteis (segunda a sexta) que restam na competência. Ajuste por feriados e escala."
          : closed ? "Competência encerrada: informe os dias de trabalho para calcular A visitar/dia." : "Informe os dias de trabalho para calcular A visitar/dia."}</p>
      </div>
    </div>
    <TableScroll label="Resultado por microárea" className="rounded-lg border">
      <table className="w-full min-w-[660px] text-left text-sm [&_td]:p-2.5 [&_td]:tabular-nums [&_th]:p-2.5 [&_th]:font-medium">
        <thead className="bg-muted"><tr>
          <th scope="col" className={pinnedHead}>Por</th><th scope="col">Sem realizada</th><th scope="col">A visitar / Dia</th>
          <th scope="col">Cobertura</th><th scope="col">Total</th><th scope="col">Até 30 dias</th><th scope="col">Mais de 30 dias</th>
        </tr></thead>
        <tbody>{[{...data.totals,area:""},...data.areas].map(row => {
          const pct = coveragePercent(row.completed, row.population);
          const covTone = coverageTone(pct, row.population);
          const unknownArea = row.area === "unknown";
          const where = row.area ? `na MA ${areaLabel(row.area)}` : "na equipe";
          return <tr key={row.area} className={`border-t ${!row.area ? "font-medium" : ""}`}>
            <td className={pinnedCell}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="link" className="h-auto p-0 font-semibold text-primary pointer-coarse:min-h-11" onClick={() => focusArea(row.area)}>
                  {row.area ? `MA ${areaLabel(row.area)}` : "Equipe"}
                </Button>
                {unknownArea && <StatusPill tone="attention">Inconsistência</StatusPill>}
              </div>
            </td>
            <td><CountLink count={row.noCompleted} label={`pessoas sem realizada ${where}`} onOpen={() => focusArea(row.area, "unrecorded")} /></td>
            <td>{validDays ? format(Math.ceil(row.noCompleted / days)) : <Missing label="Informe os dias de trabalho" />}</td>
            <td className="min-w-[140px]">
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className={`h-full ${barColors[covTone]}`} style={{ width: `${pct}%` }} />
                </div>
                <StatusPill tone={covTone}>{ratio(row.completed, row.population)}</StatusPill>
              </div>
            </td>
            <td>{format(row.population)}</td>
            <td><CountLink count={row.recent} label={`pessoas com realizada até 30 dias ${where}`} onOpen={() => focusArea(row.area, "recent")} /></td>
            <td><CountLink count={row.over30} label={`pessoas com realizada há mais de 30 dias ${where}`} onOpen={() => focusArea(row.area, "over30")} /></td>
          </tr>;
        })}</tbody>
      </table>
    </TableScroll>
    <MethodNote>
      <p>A janela escolhida define o horizonte. A população usa os vínculos atuais do PEC.</p>
      <p>O resultado utiliza os filtros de população, ocupação e data. Recência e desfecho filtram a lista e o mapa. Eventos sem desfecho reconhecido nesta população: {format(data.totals.unknown)}.</p>
    </MethodNote>
  </section>;
}

function FollowPercent({ data, focusArea }: { data: FollowUp; focusArea: (area: string) => void }) {
  return <Card className="shadow-none"><CardContent className="space-y-4 p-4">
    <p className="max-w-[75ch] text-sm">Percentual = pessoas com pelo menos dois contatos elegíveis e uma prática de cuidado ÷ população atualmente vinculada no recorte × 100.</p>
    <TableScroll label="Percentual de acompanhamento por microárea">
      <table className="w-full min-w-[500px] text-left text-sm [&_td]:p-2 [&_td]:tabular-nums [&_th]:p-2 [&_th]:font-medium">
        <thead><tr><th scope="col" className={pinnedHead}>Por</th><th scope="col" className="text-right">Resultado</th><th scope="col" className="text-right">Numerador</th>
          <th scope="col" className="text-right">Denominador</th><th scope="col" className="text-right">Sem prática</th><th scope="col" className="text-right">CI em 24 meses</th></tr></thead>
        <tbody>{[{...data.totals,area:""},...data.areas].map(row => <tr key={row.area} className="border-t">
          <td className={pinnedCell}><Button variant="link" className="h-auto p-0 text-primary pointer-coarse:min-h-11" onClick={() => focusArea(row.area)}>{row.area ? `MA ${areaLabel(row.area)}` : "Equipe"}</Button></td>
          <td className="text-right font-medium">{ratio(row.tracked,row.population)}</td>
          <td className="text-right">{format(row.tracked)}</td><td className="text-right">{format(row.population)}</td>
          <td className="text-right">{format(row.missingPractice)}</td><td className="text-right">{format(row.ciFresh)}</td>
        </tr>)}</tbody>
      </table>
    </TableScroll>
    <p className="text-sm text-muted-foreground">Estimativa gerencial para a equipe e seus prestadores vinculados na mesma unidade. Fichas disponíveis no PEC podem ter outro status no Siaps.</p>
  </CardContent></Card>;
}

function FollowHistory({ team, month }: { team: PecTeam; month: string }) {
  const history = usePecPanel(team, month, ["CVAT4"]);
  return <Card className="shadow-none"><CardContent className="space-y-3 p-4">
    <h2 className="text-lg font-semibold">Série histórica</h2>
    <p className="text-sm text-muted-foreground">CVAT4 local por equipe, reconstituído no histórico auditado do PEC. O recorte usa a população identificável e a regra exibida no indicador.</p>
    {history.isPending && <SectionSkeleton lines={4} label="Consultando competências do PEC…" />}
    {history.isError && <ErrorBlock title="Não foi possível carregar a série histórica do CVAT4" error={history.error}
      retrying={history.isFetching} onRetry={() => void history.refetch()} scope={`${team.unitName} · ${team.name}`} />}
    {history.data?.indicators[0]?.history.map(item => <div className="grid grid-cols-[5rem_minmax(5rem,20rem)_1fr] items-center gap-2 text-sm tabular-nums" key={item.referenceMonth}>
      <span>{formatCompetence(item.referenceMonth)}</span>
      {item.status === "READY" ? <>
        <meter className="w-full" min={0} max={100} value={item.value} aria-label={`CVAT4 em ${formatCompetence(item.referenceMonth)}`} />
        <span>{format(item.value)}% · {item.numerator}/{item.denominator}</span>
      </> : <span className="col-span-2">{item.reason}</span>}
    </div>)}
  </CardContent></Card>;
}

const scoreModes = { localCare:"Acompanhamento por cadastro e-SUS", referenceCare:"Acompanhamento por parâmetro",
  localFinal:"Vínculo e acompanhamento por cadastro", referenceFinal:"Vínculo e acompanhamento por parâmetro" };
function FollowScore({ scope }: { scope: Scope }) {
  const [mode,setMode] = useState<keyof typeof scoreModes>("localCare");
  const scores = useQuery({ queryKey:["pec-workspace-score",scope], retry:false,gcTime:0,refetchOnWindowFocus:false,
    queryFn:async ({signal}) => (await workspaceRequest("follow-up/score",scope,signal)).json() as Promise<Awaited<ReturnType<typeof loadFollowScore>>> });
  const reference = mode === "referenceCare" || mode === "referenceFinal";
  const combined = mode === "localFinal" || mode === "referenceFinal";
  const scoresHistory = scores.data?.history.map(item => {
    const dimension = reference ? item.parameter : item.cadastral;
    const raw = dimension?.followUpScore ?? null;
    const care = raw === null || !dimension ? null : Math.min(7,raw + dimension.bonus);
    const registry = dimension?.enrollmentScore ?? null;
    const points = combined ? registry === null || care === null ? null : registry + care : care;
    const classification = points === null || raw === null ? null : combined ?
      points>8.5 ? "Ótimo" : points>=7 ? "Bom" : points>=5 ? "Suficiente" : "Regular" :
      raw===7 ? "Ótimo" : raw===5.25 ? "Bom" : raw===3.5 ? "Suficiente" : "Regular";
    return { ...item,dimension,points,classification };
  });
  return <Card className="shadow-none"><CardContent className="space-y-3 p-4">
    <div className="max-w-sm"><Select label="Modo do escore" value={mode} choices={scoreModes} onChange={value => setMode(value as keyof typeof scoreModes)} /></div>
    <p className="max-w-[75ch] text-sm">{reference ? "Denominador: parâmetro territorial conciliado (IBGE/SCNES)." : "Denominador: população identificada e vinculada no histórico auditado do PEC."} Estimativa mensal por equipe conforme NT 30/2025. O resultado quadrimestral publicado está em Vínculo e Acompanhamento.</p>
    <details className="rounded-md border p-2 text-sm"><summary className="cursor-pointer font-medium">Fórmula e suporte</summary>
      <p>Índice de acompanhamento = (1 × pessoas sem prioridade + 1,2 × prioridade demográfica + 1,3 × PBF/BPC + 2,5 × ambas) ÷ denominador × 100.</p>
      <p>Índice de cadastro = (0,75 × somente CI atualizado + 1,5 × CI e CDT atualizados) ÷ denominador × 100. O modo combinado soma os escores de cadastro e acompanhamento. O bônus de avaliações tem teto na dimensão de acompanhamento.</p>
    </details>
    {scores.isPending && <SectionSkeleton lines={4} label="Consultando suporte do escore…" />}
    {scores.isError && <ErrorBlock title="Não foi possível carregar o escore de acompanhamento" error={scores.error}
      retrying={scores.isFetching} onRetry={() => void scores.refetch()} />}
    {scoresHistory && <TableScroll label="Série histórica do escore">
      <table className="w-full min-w-[40rem] text-left text-sm [&_td]:p-2 [&_td]:tabular-nums [&_th]:p-2 [&_th]:font-medium">
        <caption className="text-left font-semibold">Série histórica do escore</caption>
        <thead><tr><th scope="col">Competência</th><th scope="col">Resultado</th><th scope="col">Classificação</th><th scope="col">Suporte</th></tr></thead>
        <tbody>{scoresHistory.map(item => <tr key={item.month} className="border-t">
          <td>{formatCompetence(item.month)}</td><td>{item.points === null ? "Indisponível" : `${format(item.points)} / ${combined ? 10 : 7}`}</td>
          <td>{item.classification ?? "—"}</td>
          <td>{item.dimension ? <>Acompanhados {item.dimension.count} · Denominador {item.dimension.referencePopulation} · Índice {format(item.dimension.followUp)}
            {combined && ` · Índice cadastral ${format(item.dimension.registry)}`}{item.points === null && " · Faixa sem classificação inequívoca na nota"}</> : item.reason}</td>
        </tr>)}</tbody>
      </table>
    </TableScroll>}
    <Link className="text-sm font-semibold text-primary underline underline-offset-4 hover:text-primary/80" to={`/vinculos?cnes=${scope.cnes}&ine=${scope.ine}&competencia=${scope.month}`}>Abrir resultado de Vínculo e Acompanhamento</Link>
  </CardContent></Card>;
}

function MicroareaPerformance({ data, focusArea }: { data: Visits; focusArea: (area: string, recency?: string) => void }) {
  // Primeiro quem tem mais gente a visitar: a ordem vira plano de trabalho, não classificação de quem foi pior.
  const rows = [...data.areas].sort((a,b) => b.noCompleted - a.noCompleted || a.area.localeCompare(b.area));
  return <section aria-label="Prioridade por microárea" className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground">
    <div className="space-y-1">
      <h2 className="text-lg font-semibold">Prioridade por microárea</h2>
      <p className="max-w-[75ch] text-sm text-muted-foreground">Ordem: microáreas com mais pessoas sem visita realizada na janela primeiro. Resultado = pessoas distintas com visita realizada na janela ÷ pessoas atualmente vinculadas à microárea no grupo selecionado.</p>
    </div>
    <TableScroll label="Prioridade por microárea" className="rounded-lg border">
      <table className="w-full min-w-[38rem] text-left text-sm [&_td]:p-2.5 [&_td]:tabular-nums [&_th]:p-2.5 [&_th]:font-medium">
        <thead className="bg-muted"><tr>
          <th scope="col" className={pinnedHead}>Microárea</th><th scope="col">A visitar</th><th scope="col">Resultado</th>
          <th scope="col">ACS / TACS</th><th scope="col">UBS</th><th scope="col">INE</th>
        </tr></thead>
        <tbody>{rows.map((row,index) => {
          const pct = coveragePercent(row.completed, row.population);
          const covTone = coverageTone(pct, row.population);
          const unknownArea = row.area === "unknown";
          return <tr key={row.area} className="border-t">
            <td className={pinnedCell}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">{index+1}º</span>
                <Button variant="link" className="h-auto p-0 font-semibold text-primary pointer-coarse:min-h-11" onClick={() => focusArea(row.area)}>{areaLabel(row.area)}</Button>
                {unknownArea && <StatusPill tone="attention">Inconsistência</StatusPill>}
              </div>
            </td>
            <td><CountLink count={row.noCompleted} label={`pessoas sem realizada na MA ${areaLabel(row.area)}`} onOpen={() => focusArea(row.area, "unrecorded")} /></td>
            <td><StatusPill tone={covTone}>{ratio(row.completed,row.population)} · {row.completed}/{row.population}</StatusPill></td>
            <td>{row.workers.length ? row.workers.join(", ") : <StatusPill tone="attention">Sem autoria no recorte</StatusPill>}</td>
            <td>{data.team.unitName}</td><td>{data.team.ine}</td>
          </tr>;
        })}</tbody>
      </table>
    </TableScroll>
    <p className="text-sm text-muted-foreground">ACS/TACS identifica quem registrou a última tentativa na janela. Os grupos clínicos refletem marcações do CI. O vínculo e a microárea da população são atuais.</p>
  </section>;
}

function Workspace({ mode, scope, benefit, summary, team }: { mode: Mode; scope: Scope; benefit: boolean; summary: boolean; team: PecTeam }) {
  const start = { ...initialFields, group: benefit ? "benefit" : "all" };
  const [fields, setFields] = useState(start);
  const [submitted, setSubmitted] = useState(fields);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<Sort>("name");
  const [descending, setDescending] = useState(false);
  const [tab, setTab] = useState(summary ? "result" : "list");
  const closed = workingDaysLeft(scope.month) === 0;
  const [days, setDays] = useState(() => workingDaysLeft(scope.month));
  const [extra, setExtra] = useState(summary);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isVisits = mode === "visits";
  const filtered = isVisits ? { window: submitted.window, outcome: submitted.outcome, recency: submitted.recency, day: submitted.day,
    cbo: submitted.cbo, professional: submitted.professional,segment:submitted.segment } : { group: submitted.group, status: submitted.status };
  const body = { ...scope, page, sort, descending, ...Object.fromEntries(Object.entries({
    area: submitted.area,search: submitted.search,...filtered,
  }).filter(([,value]) => value)) };
  const query = useQuery({
    queryKey: ["pec-workspace",mode,body],
    queryFn: async ({ signal }) => (await workspaceRequest(mode,body,signal)).json() as Promise<Visits | FollowUp>,
    // gcTime 0 mantém a política de não guardar dado nominal; a página anterior só fica visível enquanto a nova chega.
    retry: false, refetchOnWindowFocus: false, gcTime: 0, placeholderData: keepPreviousData,
  });
  // O perfil só decide se a série CVAT4 aparece (Acompanhamento); o superadmin já sai do useAuth.
  const profile = useQuery({
    queryKey: ["workspace-profile"], queryFn: ({ signal }) => pecJson<{ role: string; pecIdentity?: unknown; generalIndicators?: boolean }>("profile",undefined,signal),
    retry: false, staleTime: 300_000, enabled: !isVisits && !isAdmin,
  });
  const set = (key: keyof Fields) => (value: string) => setFields(old => ({ ...old,[key]:value }));
  const dataAreas: Array<{ area: string }> | undefined = query.data?.areas;
  const areaChoices = useAreaChoices(dataAreas?.map(row => row.area), fields.area);
  const secondary: Array<keyof Fields> = isVisits ? ["segment", "window", "outcome", "cbo", "day", "professional"] : ["group"];
  const activeSecondary = secondary.filter(key => submitted[key] !== initialFields[key]).length;
  function sortBy(next: Sort) {
    setDescending(current => next === sort ? !current : false);
    setSort(next);
    setPage(1);
  }
  function focusArea(area: string, recency?: string) {
    const filters = { ...submitted, area, recency: recency ?? (isVisits ? "unrecorded" : submitted.recency) };
    setFields(filters);
    setSubmitted(filters);
    setPage(1);
    setTab("list");
  }
  async function exportPage(format: "xlsx" | "pdf") {
    setExportError("");
    setExporting(true);
    try {
      await downloadWorkspace(mode,body,format);
    } catch (error) { setExportError(error instanceof Error ? error.message : "Falha na exportação."); }
    finally { setExporting(false); }
  }
  const data = query.data;
  const scopeText = `${team.unitName} · ${team.name} · competência ${formatCompetence(scope.month)}`;
  return <>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={event => {
      event.preventDefault(); setPage(1); setSubmitted({ ...fields,area:fields.area.trim(),search:fields.search.trim() });
      if (page === 1 && Object.keys(fields).every(key => fields[key as keyof Fields] === submitted[key as keyof Fields])) void query.refetch();
    }}>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">Nome<Input value={fields.search} onChange={event => set("search")(event.target.value)} maxLength={100} /></label>
      <Select label="Microárea" value={fields.area} onChange={set("area")} choices={areaChoices} />
      {isVisits
        ? <Select label="Recência da realizada" value={fields.recency} onChange={set("recency")} choices={recencies} />
        : <Select label="Situação" value={fields.status} onChange={set("status")} choices={followStatuses} />}
      <MoreFilters active={activeSecondary}>
        {isVisits ? <>
          {summary && <Select label="Grupo" value={fields.segment} onChange={set("segment")} choices={segments} />}
          <Select label="Janela de visitas" value={fields.window} onChange={set("window")} choices={{ five:"Cinco meses",month:"Competência selecionada" }} />
          <Select label="Desfecho da última tentativa" value={fields.outcome} onChange={set("outcome")} choices={{ "":"Todos",...statuses }} />
          <Select label="Ocupação" value={fields.cbo} onChange={set("cbo")} choices={{ "":"ACS e TACS","515105":"ACS","322255":"TACS" }} />
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">Data da visita<Input type="date" min={scope.month + "-01"}
            max={new Date(Date.parse(shiftApsCompetence(scope.month,1) + "-01T00:00:00Z") - 86400000).toISOString().slice(0,10)}
            value={fields.day} onChange={event => set("day")(event.target.value)} /></label>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">Código do profissional no PEC<Input inputMode="numeric" pattern="[1-9][0-9]{0,12}"
            value={fields.professional} placeholder="Opcional" aria-describedby={`${mode}-professional-hint`} onChange={event => set("professional")(event.target.value)} />
            <span id={`${mode}-professional-hint`} className="text-xs font-normal text-muted-foreground">Número interno do profissional. Deixe em branco para todos.</span></label>
        </> : <Select label="Vulnerabilidade" value={fields.group} onChange={set("group")} choices={groups} />}
      </MoreFilters>
      <Button type="submit" className={touchTarget} disabled={query.isFetching}><Filter aria-hidden="true" className="size-4" />Buscar</Button>
    </form>
    {!data && query.isPending && <TableSkeleton label="Consultando o PEC local…" />}
    {query.isError && <ErrorBlock title={isVisits ? "Não foi possível consultar as visitas dos cidadãos" : "Não foi possível consultar o acompanhamento dos cidadãos"}
      error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} scope={scopeText} updatedAt={query.dataUpdatedAt} />}
    {data && !query.isError && <>
      <p className="text-sm text-muted-foreground">Fonte PEC local · {dayLabel(data.period.start)} a {dayLabel(data.period.asOf)} · Consulta em {new Date(data.period.queriedAt).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}.</p>
      <p className="text-sm text-muted-foreground">Os filtros usam o vínculo e a microárea atuais da fonte. Se o PEC receber novos registros, os resultados e as páginas podem mudar.</p>
      {"latestObserved" in data && (!data.latestObserved || data.latestObserved < data.period.asOf) && <div role="status"><ModuleNotice>
        Cobertura possivelmente parcial. Última visita ACS/TACS observada na instalação: {dayLabel(data.latestObserved)}.
      </ModuleNotice></div>}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto" aria-label={isVisits ? "Vistas de visitas" : "Vistas de acompanhamento"}>
          <TabsTrigger value="list" className="pointer-coarse:h-11 pointer-coarse:px-4">Lista</TabsTrigger>
          <TabsTrigger value="result" className="pointer-coarse:h-11 pointer-coarse:px-4">{isVisits ? "Resultado" : "Percentual"}</TabsTrigger>
          <TabsTrigger value="third" className="pointer-coarse:h-11 pointer-coarse:px-4">{isVisits ? "Mapa" : "Escore"}</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11 pointer-coarse:pr-2">
              <input type="checkbox" className="size-4 accent-primary pointer-coarse:size-5" checked={extra} onChange={event => setExtra(event.target.checked)} /> Colunas de gestão
            </label>
            {isAdmin && isVisits && (["xlsx","pdf"] as const).map(format =>
              <Button key={format} size="sm" variant="outline" className={touchTarget} disabled={exporting || !data.rows.length} onClick={() => void exportPage(format)}>
                <Download aria-hidden="true" className="size-4" /> {format.toUpperCase()} da página
              </Button>)}
          </div>
          {exportError && <ErrorBlock title="Não foi possível exportar a página" error={exportError} />}
          <Card className="min-w-0 overflow-hidden shadow-none"><PersonTable key={JSON.stringify(body)} data={data} mode={mode} scope={scope} sort={sort} descending={descending} onSort={sortBy} extra={extra} /></Card>
          <nav className="flex flex-wrap items-center justify-end gap-3 text-sm" aria-label="Paginação">
            <Button size="sm" variant="outline" className={touchTarget} disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span role="status" className="tabular-nums">{data.rows.length ? (page - 1) * data.pageSize + 1 : 0}–{data.rows.length ? (page - 1) * data.pageSize + data.rows.length : 0} de {format(data.total)} pessoas</span>
            <Button size="sm" variant="outline" className={touchTarget} disabled={page >= 500 || page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Próxima</Button>
          </nav>
        </TabsContent>
        <TabsContent value="result" className="space-y-3">
          {"cells" in data ? <>
            {summary && <MicroareaPerformance data={data} focusArea={focusArea} />}
            <Results data={data} days={days} setDays={setDays} focusArea={focusArea} closed={closed} />
          </> : <>
            {isAdmin && <Button size="sm" variant="outline" className={touchTarget} disabled={exporting} onClick={() => void exportPage("xlsx")}>
              <Download aria-hidden="true" className="size-4" />Exportar agregado em XLSX
            </Button>}
            {exportError && <ErrorBlock title="Não foi possível exportar o agregado" error={exportError} />}
            <FollowPercent data={data} focusArea={focusArea} />
            {/* A série CVAT4 usa o painel de indicadores: contas do PEC sem recurso de Relatórios recebem 403 nele. */}
            {tab === "result" && (isAdmin || !profile.data?.pecIdentity || profile.data?.generalIndicators) && <FollowHistory team={team} month={scope.month} />}
          </>}
        </TabsContent>
        <TabsContent value="third">
          {"cells" in data ? <Card className="shadow-none"><CardContent className="space-y-4 p-4">
            <p className="text-sm">Posição agrupada da última tentativa no mesmo recorte da lista. {format(data.unlocated)} pessoas com tentativa sem coordenada válida e {format(data.hidden)} em células abaixo do mínimo.</p>
            <GeographicGrid cells={data.cells} label="pessoas" population="pessoas" />
          </CardContent></Card> : tab === "third" && <FollowScore scope={scope} />}
        </TabsContent>
      </Tabs>
    </>}
    <p className="text-xs text-muted-foreground">{isVisits ?
      "O PEC registra o dia da visita. No mesmo dia, a chave nativa desempata a exibição sem presumir a hora." :
      "PBF ou BPC usa a declaração positiva no CI consultado. Ausência de declaração ou vigência confirmada mantém o benefício indeterminado."}</p>
  </>;
}

function Families({ scope, team }: { scope: Scope; team: PecTeam }) {
  // Ordem das colunas: responsável (preso no celular), depois a decisão (visitado, dias) e os dados de apoio.
  const columns = { name:"Responsável familiar",recent:"Visitado",days:"Dias",area:"MA",birth:"Nascimento",age:"Idade" } as const;
  const [filters,setFilters] = useState({ search:"",area:"",recency:"all" });
  const [submitted,setSubmitted] = useState(filters);
  const [page,setPage] = useState(1);
  const [order,setOrder] = useState<{ sort: keyof typeof columns; descending: boolean }>({sort:"name",descending:false});
  const [tab,setTab] = useState("list");
  const [error,setError] = useState("");
  const [downloading,setDownloading] = useState(false);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const body = { ...scope,...order,page,recency:submitted.recency,area:submitted.area || undefined,search:submitted.search || undefined };
  const query = useQuery({ queryKey:["pec-workspace-families",body], retry:false,gcTime:0,refetchOnWindowFocus:false,
    queryFn:async ({signal}) => (await workspaceRequest("families",body,signal)).json() as Promise<Awaited<ReturnType<typeof loadFamilyVisits>>> });
  const data = query.data;
  const areaChoices = useAreaChoices(data?.areas.map(row => row.area), filters.area);
  async function download(format: "pdf" | "xlsx") {
    setError(""); setDownloading(true);
    try { await downloadWorkspace("families",body,format); }
    catch (e) { setError(e instanceof Error ? e.message : "Falha na exportação."); }
    finally { setDownloading(false); }
  }
  function focus(area: string, recency = submitted.recency) {
    const next = { ...submitted, area, recency };
    setFilters(next); setSubmitted(next); setPage(1); setTab("list");
  }
  return <>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={event => {
      event.preventDefault(); setSubmitted(filters); setPage(1);
      if (page===1 && filters===submitted) void query.refetch();
    }}>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">Nome do responsável familiar<Input value={filters.search} maxLength={100}
        onChange={e => setFilters({ ...filters,search:e.target.value })} /></label>
      <Select label="Microárea" value={filters.area} choices={areaChoices} onChange={area => setFilters({ ...filters,area })} />
      <Select label="Recência" value={filters.recency} choices={{ all:"Todas",recent:recencies.recent,over30:recencies.over30,unrecorded:recencies.unrecorded }}
        onChange={recency => setFilters({ ...filters,recency })} />
      <Button type="submit" className={touchTarget} disabled={query.isFetching}><Filter aria-hidden="true" className="size-4" />Buscar</Button>
    </form>
    {query.isPending && <TableSkeleton columns={4} label="Consultando famílias no PEC local…" />}
    {query.isError && <ErrorBlock title="Não foi possível consultar as famílias visitadas" error={query.error}
      retrying={query.isFetching} onRetry={() => void query.refetch()} scope={`${team.unitName} · ${team.name} · competência ${formatCompetence(scope.month)}`} />}
    {data && !query.isError && <>
      <p className="text-sm text-muted-foreground">Última visita realizada em algum membro da família. CI e CDT na equipe com vigência na referência. PEC local · {dayLabel(data.period.start)} a {dayLabel(data.period.asOf)}.</p>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto" aria-label="Vistas de famílias">
          <TabsTrigger value="list" className="pointer-coarse:h-11 pointer-coarse:px-4">Lista</TabsTrigger>
          <TabsTrigger value="result" className="pointer-coarse:h-11 pointer-coarse:px-4">Resultado</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="space-y-3">
          {isAdmin && <div className="flex flex-wrap gap-2">{(["pdf","xlsx"] as const).map(format =>
            <Button key={format} size="sm" variant="outline" className={touchTarget} disabled={downloading || !data.rows.length} onClick={() => void download(format)}>
              <Download aria-hidden="true" className="size-4" />{format.toUpperCase()} da página
            </Button>)}</div>}
          {error && <ErrorBlock title="Não foi possível exportar a página" error={error} />}
          {data.rows.length ? <Card className="min-w-0 overflow-hidden shadow-none"><TableScroll label="Famílias visitadas">
            <table className="w-full min-w-[640px] text-left text-sm [&_td]:p-2 [&_td]:tabular-nums">
              <thead className="bg-muted"><tr>{Object.entries(columns).map(([key,label]) => <th key={key} scope="col" className={`font-medium ${key === "name" ? pinnedHead : ""}`}
                aria-sort={key === order.sort ? (order.descending ? "descending" : "ascending") : undefined}>
                <Button size="sm" variant="ghost" className={touchTarget} onClick={() => { setOrder({sort:key as keyof typeof columns,descending:key===order.sort && !order.descending}); setPage(1); }}>
                  {label}{key === order.sort && (order.descending ? " ↓" : " ↑")}
                </Button>
              </th>)}</tr></thead>
              <tbody>{data.rows.map(family => <tr key={family.id} className="border-t">
                <td className={`${pinnedCell} min-w-[9.5rem] max-w-[12rem] md:max-w-none`}>
                  <span className="block break-words font-medium">{family.name ?? <span className="font-normal text-muted-foreground">Sem nome na fonte</span>}</span>
                  <span className="block text-xs text-muted-foreground">{format(family.members)} membros vinculados na equipe</span>
                </td>
                <td>{family.last
                  ? <StatusPill tone={family.days !== null && family.days > 30 ? "warn" : "ok"}>{dayLabel(family.last)}</StatusPill>
                  : <StatusPill tone="danger">Sem registro</StatusPill>}</td>
                <td>{family.days ?? <Missing label="Sem visita realizada" />}</td>
                <td>{areaLabel(family.area)}</td>
                <td>{family.birth ? dayLabel(family.birth) : <Missing label="Sem nascimento" />}</td>
                <td>{family.age ?? <Missing label="Idade não informada" />}</td>
              </tr>)}</tbody>
            </table>
          </TableScroll></Card> : <p role="status">Nenhuma família com evidência no recorte.</p>}
          <nav aria-label="Paginação" className="flex flex-wrap items-center justify-end gap-3 text-sm">
            <Button size="sm" variant="outline" className={touchTarget} disabled={page===1} onClick={() => setPage(page-1)}>Anterior</Button>
            <span className="tabular-nums">Página {page} · {format(data.total)} famílias</span>
            <Button size="sm" variant="outline" className={touchTarget} disabled={page>=500 || page*data.pageSize>=data.total} onClick={() => setPage(page+1)}>Próxima</Button>
          </nav>
        </TabsContent>
        <TabsContent value="result"><Card className="shadow-none"><CardContent className="p-4"><TableScroll label="Famílias por microárea">
          <table className="w-full min-w-[26rem] text-left text-sm [&_td]:p-2 [&_td]:tabular-nums [&_th]:p-2 [&_th]:font-medium">
            <thead><tr><th scope="col" className={pinnedHead}>Por</th><th scope="col" className="text-right">Sem realizada na janela</th><th scope="col" className="text-right">Total</th>
              <th scope="col" className="text-right">Até 30 dias</th><th scope="col" className="text-right">Mais de 30 dias</th></tr></thead>
            <tbody>{[{...data.totals,area:""},...data.areas].map(row => {
              const where = row.area ? `na MA ${areaLabel(row.area)}` : "na equipe";
              return <tr key={row.area} className="border-t">
                <td className={pinnedCell}><Button variant="link" className="h-auto p-0 text-primary pointer-coarse:min-h-11" onClick={() => focus(row.area)}>
                  {row.area ? `MA ${areaLabel(row.area)}` : "Equipe"}</Button></td>
                <td className="text-right"><CountLink count={row.noCompleted} label={`famílias sem realizada ${where}`} onOpen={() => focus(row.area, "unrecorded")} /></td>
                <td className="text-right">{format(row.population)}</td>
                <td className="text-right"><CountLink count={row.recent} label={`famílias com realizada até 30 dias ${where}`} onOpen={() => focus(row.area, "recent")} /></td>
                <td className="text-right"><CountLink count={row.over30} label={`famílias com realizada há mais de 30 dias ${where}`} onOpen={() => focus(row.area, "over30")} /></td>
              </tr>;
            })}</tbody>
          </table>
        </TableScroll></CardContent></Card></TabsContent>
      </Tabs>
    </>}
  </>;
}

export function PecTerritoryWorkspace({ mode, title, summary = false }: { mode: Mode | "families"; title: string; summary?: boolean }) {
  const scope = usePecScope(true, mode === "follow-up" ? ["70","76"] : undefined);
  const { team,month } = scope;
  const [search] = useSearchParams();
  const benefit = search.get("grupo") === "benefit";
  // Mesma moldura dos módulos (ModuleFrame): uma faixa só, tokens do tema e a trilha do grupo do menu lateral.
  const breadcrumb = mode === "follow-up" ? { label: "Vínculos e acompanhamento", to: "/vinculos" } : { label: "Gestão ACS", to: "/acs" };
  return <ModuleFrame title={title} icon={MapPin} breadcrumb={breadcrumb}>
    <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
      teams={scope.unitTeams.map(team => ({ id:team.ine,name:team.name }))} onReset={scope.reset}
      pecScope maxCompetence={scope.currentMonth} />
    {scope.directory.isPending && <StatsRowSkeleton count={3} label="Carregando unidades e equipes…" />}
    {scope.directory.error && <ErrorBlock title="Não foi possível carregar unidades e equipes do PEC" error={scope.directory.error}
      retrying={scope.directory.isFetching} onRetry={() => void scope.directory.refetch()} updatedAt={scope.directory.dataUpdatedAt} />}
    {team && month ? mode === "families" ? <Families key={`${team.cnes}/${team.ine}/${month}`} scope={{ cnes:team.cnes,ine:team.ine,month }} team={team} /> :
      <Workspace key={`${mode}/${team.cnes}/${team.ine}/${month}/${benefit}/${summary}`}
        mode={mode} scope={{ cnes:team.cnes,ine:team.ine,month }} benefit={benefit} summary={summary} team={team} />
      : scope.directory.isSuccess && <p role="status" className="text-sm text-muted-foreground">Nenhuma equipe ativa está disponível para o perfil.</p>}
  </ModuleFrame>;
}
