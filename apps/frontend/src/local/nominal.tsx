import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Clock3, Download, FileText, FilterX, Home, Info, Ruler, Search, Smile, Stethoscope, Syringe, XCircle,
} from "lucide-react";
import {
  CARE_LINE_CODES, CARE_LINE_STATE_LABELS, TERRITORIAL_AXIS_LABELS,
  type CareLineCode, type CareLineFilter, type CareLineTag, type ClinicalEvidenceStatus,
  type CvatAxisSummary, type TerritorialAxisFilter, type TerritorialAxisState,
} from "@shared/territorial-classification";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/access";
import { Badge } from "@/components/ui/badge";
import { CareRowDetail } from "./care-row-detail";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { INDICATOR_NAMES, isCarePracticeNominalCode, type NominalMetricCode } from "@shared/aps-indicators";
import {
  getIndicatorPractices, scoreUnitForIndicator, type IndicatorPracticeDef, type NominalPracticeItem,
  type PracticeCategory, type PracticeStatus,
} from "@shared/indicator-practices";
import { csvCell } from "@shared/local-csv";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { formatPecNumber, pecJson, PecHttpError, type NominalPage } from "./pec";
import { CvatRowDetail } from "./cvat-row-detail";
import { TableSkeleton } from "@/components/loading/skeletons";
import { formatCompetence } from "@/components/indicators/competence";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ScrollCue } from "@/components/indicators/ScrollCue";

type ContributionFilter = "counted" | "pending";
type NominalSummary = { numerator?: number; denominator?: number; value?: number };
type NominalRowItem = {
  /** Id do cidadão no PEC (só nas listas do CVAT), para abrir o detalhe da linha. */
  person?: string;
  name: string;
  numerator?: number;
  denominator?: number;
  birthDate?: string | null;
  motherName?: string | null;
  microArea?: string | null;
  priorityAge?: boolean;
  cohortStage?: "ongoing" | "completed" | "postpartum";
  trimesterStage?: "completed" | "postpartum" | "trimester_1" | "trimester_2" | "trimester_3" | "ongoing_no_dum";
  practices?: NominalPracticeItem[];
  individualDate?: string | null;
  householdDate?: string | null;
  individualCurrent?: boolean;
  householdCurrent?: boolean;
  contactsCount?: number | null;
  lastContactDate?: string | null;
  hasCareContact?: boolean | null;
  territorialAxis?: {
    code: TerritorialAxisState;
    label: string;
    tracked: boolean;
  };
  careLines?: CareLineTag[];
  clinicalEvidence?: ClinicalEvidenceStatus;
};
type NominalResult = Omit<NominalPage, "rows"> & {
  rows: NominalRowItem[];
  total?: number;
  teamType?: "70" | "76";
  eapAutoCredit?: boolean;
  practiceSummary?: Record<"A" | "B" | "C" | "D", { weight: 20 | 30 | 30 | 20; eligible: number; met: number }>;
  axisSummary?: CvatAxisSummary;
};

const formatDateBr = (iso: string | null | undefined) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "—";

const formatMicroArea = (area: string | null | undefined) => {
  if (!area) return "—";
  if (area === "FA") return "Fora de área";
  if (area === "unknown") return "Não informada";
  return `MA ${area}`;
};

function computeAge(birthIso: string | null | undefined, competenceMonth: string) {
  if (!birthIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthIso) || !/^\d{4}-\d{2}$/.test(competenceMonth)) return null;
  const [by, bm, bd] = birthIso.split("-").map(Number);
  const cy = Number(competenceMonth.slice(0, 4));
  const cm = Number(competenceMonth.slice(5, 7));
  const endDay = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  let age = cy - by;
  if (cm < bm || (cm === bm && endDay < bd)) age -= 1;
  return age >= 0 ? age : null;
}

function cvatDiagnosis(code: NominalMetricCode | undefined, row: NominalRowItem) {
  if (!code || !code.startsWith("CVAT")) return null;
  const num = row.numerator ?? 0;
  if (code === "CVAT1") {
    return num > 0 ? "MICI válido vinculado" : "Sem MICI vinculado";
  }
  if (code === "CVAT2") {
    return num > 0 ? "Domicílio vinculado" : "Sem ficha domiciliar vinculada";
  }
  if (code === "CVAT3") {
    if (num > 0) return "CI e CDT em dia (<=24m)";
    if (!row.individualCurrent && !row.householdCurrent) return "CI e CDT ausentes ou defasados (>24m)";
    if (!row.individualCurrent) return "CI ausente ou defasado (>24m)";
    return "CDT ausente ou defasado (>24m)";
  }
  if (num > 0) {
    return `Acompanhamento completo (${formatPecNumber.format(row.contactsCount ?? 0)} contatos em 12m)`;
  }
  if (!row.individualCurrent) return "CI ausente ou defasado (>24m)";
  const count = row.contactsCount ?? 0;
  if (count === 0) return "Sem contatos em 12m";
  if (count === 1) return "Apenas 1 contato (mínimo 2)";
  if (!row.hasCareContact) return "Sem contato assistencial elegível";
  return "Critério em verificação";
}

function FormStatusPill({ label, date, current }: { label: string; date?: string | null; current?: boolean }) {
  const tone = !date
    ? "border-status-danger/30 bg-status-danger/10 text-destructive-text"
    : current
      ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
      : "border-status-warn/70 bg-status-warn/15 text-status-warn-text";
  const state = !date ? "Ausente" : current ? "Em dia" : "Defasado";
  const Icon = !date ? XCircle : current ? CheckCircle2 : Clock3;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${tone}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}: {state}</span>
      {date && <span className="tabular-nums opacity-85">({formatDateBr(date)})</span>}
    </span>
  );
}

function formatAgeLabel(birthIso: string | null | undefined, competenceMonth: string, code?: NominalMetricCode) {
  if (!birthIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthIso) || !/^\d{4}-\d{2}$/.test(competenceMonth)) return null;
  const [by, bm, bd] = birthIso.split("-").map(Number);
  const cy = Number(competenceMonth.slice(0, 4));
  const cm = Number(competenceMonth.slice(5, 7));
  const endDay = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  let years = cy - by;
  let months = cm - bm;
  if (endDay < bd) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return null;
  if (code === "C2" && years < 2) {
    const totalMonths = years * 12 + months;
    return totalMonths === 1 ? "1 mês" : `${totalMonths} meses`;
  }
  return years === 1 ? "1 ano" : `${years} anos`;
}

function practiceStatusText(status: PracticeStatus) {
  if (status === "met") return "Em dia";
  if (status === "incomplete") return "Incompleto";
  if (status === "not_applicable") return "Não aplicável";
  return "Pendente";
}

export function isEapAutoCreditedPractice(
  item: Pick<NominalPracticeItem, "status" | "eapAutoCredit">,
  practiceDef?: Pick<IndicatorPracticeDef, "eapAutoCredit">,
  teamTypeCode?: string | null,
): boolean {
  if (item.status !== "met") return false;
  if (typeof item.eapAutoCredit === "boolean") return item.eapAutoCredit;
  return Boolean(teamTypeCode === "76" && practiceDef?.eapAutoCredit === true);
}

async function fetchContributionsCsvPage(params: URLSearchParams): Promise<NominalResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 35_000);
  try {
    const response = await fetch(`/api/local/contributions?${params}`, {
      cache: "no-store",
      signal: controller.signal,
      headers: { "X-Export-Format": "csv" },
    });
    if (response.status === 401) {
      window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      throw new Error("Sua sessão expirou.");
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 403 && body?.code === "PASSWORD_CHANGE_REQUIRED") window.location.replace("/trocar-senha");
      throw new PecHttpError(body?.message ?? "Não foi possível exportar o CSV. Tente novamente.", response.status);
    }
    return response.json() as Promise<NominalResult>;
  } catch (failure) {
    if (timedOut) throw new PecHttpError("A exportação demorou além do esperado. Tente filtrar o recorte.", 504);
    throw failure;
  } finally {
    clearTimeout(timer);
  }
}

export function practiceDisplayText(status: PracticeStatus, eapAutoCredit = false): string {
  if (eapAutoCredit) return "Crédito normativo eAP (sem visita)";
  return practiceStatusText(status);
}

function practiceIconForCategory(category: PracticeCategory) {
  switch (category) {
    case "vaccine": return Syringe;
    case "visit": return Home;
    case "consultation": return Stethoscope;
    case "pressure": return Activity;
    case "measurement": return Ruler;
    case "dental": return Smile;
    case "feet": return Activity;
    default: return FileText;
  }
}

function cohortStageBadge(stage?: "ongoing" | "completed" | "postpartum", trimester?: "completed" | "postpartum" | "trimester_1" | "trimester_2" | "trimester_3" | "ongoing_no_dum") {
  if (trimester === "trimester_1") return <Badge variant="outline">1º trimestre</Badge>;
  if (trimester === "trimester_2") return <Badge variant="outline">2º trimestre</Badge>;
  if (trimester === "trimester_3") return <Badge variant="outline">3º trimestre</Badge>;
  if (trimester === "ongoing_no_dum") return <Badge variant="warn">Em acompanhamento (DUM pendente)</Badge>;
  if (!stage) return null;
  if (stage === "completed") return <Badge variant="outline">Coorte encerrada</Badge>;
  if (stage === "postpartum") return <Badge variant="info">Puerpério</Badge>;
  return <Badge variant="outline">Em acompanhamento</Badge>;
}

function PracticePill({ item, highlighted, eapAutoCredit = false }: { item: NominalPracticeItem; highlighted?: boolean; eapAutoCredit?: boolean }) {
  const Icon = eapAutoCredit
    ? Info
    : item.status === "met"
      ? CheckCircle2
      : item.status === "incomplete"
        ? AlertTriangle
        : XCircle;
  const CategoryIcon = practiceIconForCategory(item.category);
  const tone = eapAutoCredit
    ? "border-primary/25 bg-accent text-primary"
    : item.status === "met"
      ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
      : item.status === "incomplete"
        ? "border-status-warn/70 bg-status-warn/15 text-status-warn-text"
        : "border-status-danger/35 bg-status-danger/10 text-destructive-text";
  const ring = highlighted ? "ring-1 ring-primary" : "";
  const statusText = practiceDisplayText(item.status, eapAutoCredit);
  return (
    <span
      title={`${item.label} · ${statusText} (${item.weight} pts)`}
      aria-label={`${item.label}: ${statusText}`}
      className={`inline-flex items-center justify-center rounded-md border p-1 ${tone} ${ring}`}
    >
      <CategoryIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <Icon className="size-3 shrink-0 opacity-80" aria-hidden="true" />
      <span className="sr-only">{eapAutoCredit ? `${item.shortLabel} · Crédito eAP` : item.shortLabel}: {statusText}</span>
    </span>
  );
}

function TerritorialAxisBadge({ code }: { code?: TerritorialAxisState }) {
  if (!code) return null;
  const tone = code === "ter_updated_tracked"
    ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
    : code === "ter_updated_untracked"
      ? "border-status-warn/70 bg-status-warn/15 text-status-warn-text"
      : "border-status-danger/35 bg-status-danger/10 text-destructive-text";
  const Icon = code === "ter_updated_tracked" ? CheckCircle2 : code === "ter_updated_untracked" ? Clock3 : AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${tone}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{TERRITORIAL_AXIS_LABELS[code]}</span>
    </span>
  );
}

function CareLineTagsCell({ row, month, cnes, ine }: {
  row: NominalRowItem; month: string; cnes: string; ine: string;
}) {
  const tags = row.careLines ?? [];
  const scopeParams = new URLSearchParams({ cnes, ine, month, tab: "nominal" }).toString();
  if (tags.length > 0) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {tags.map(tag => {
          const tone = tag.state === "eligible_met"
            ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
            : tag.state === "eligible_partial"
              ? "border-status-warn/70 bg-status-warn/15 text-status-warn-text"
              : tag.state === "eligible_pending"
                ? "border-status-danger/35 bg-status-danger/10 text-destructive-text"
                : "border-border bg-muted text-muted-foreground";
          const Icon = tag.state === "eligible_met"
            ? CheckCircle2
            : tag.state === "eligible_partial"
              ? AlertTriangle
              : tag.state === "eligible_pending"
                ? XCircle
                : Info;
          return (
            <Link
              key={tag.code}
              to={`/indicador/${tag.code}?${scopeParams}`}
              title={`${tag.label} · ${CARE_LINE_STATE_LABELS[tag.state]} (${tag.numerator}/${tag.denominator}) — abrir lista nominal`}
              aria-label={`${tag.label}: ${CARE_LINE_STATE_LABELS[tag.state]} (${tag.numerator}/${tag.denominator})`}
              className={`inline-flex items-center justify-center rounded-md border p-1 transition-opacity hover:opacity-85 ${tone}`}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{tag.label} · {CARE_LINE_STATE_LABELS[tag.state]} ({tag.numerator}/{tag.denominator})</span>
            </Link>
          );
        })}
      </div>
    );
  }
  if (row.clinicalEvidence === "source_unavailable") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        <Info className="size-3 shrink-0" aria-hidden="true" />
        <span>Fonte clínica indisponível ou não autorizada</span>
      </span>
    );
  }
  if (row.clinicalEvidence === "insufficient_evidence_missing_ci") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-status-warn/70 bg-status-warn/15 px-2 py-0.5 text-xs font-medium text-status-warn-text">
        <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
        <span>Evidência insuficiente (sem CI no PEC)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <span>Sem linha C2–C7 elegível observada</span>
    </span>
  );
}

function NominalRows({ team, month, code, contribution, practice, cohortStage, search, area, territorialFilter, careLine, page, setPage }: {
  team: PecTeam; month: string; code?: NominalMetricCode; contribution?: ContributionFilter;
  practice?: string; cohortStage?: string; search: string; area: string;
  territorialFilter?: TerritorialAxisFilter; careLine?: CareLineFilter;
  page: number; setPage: (page: number) => void;
}) {
  // A página exibida fica na tela enquanto a próxima carrega: os botões de paginação não remontam e o foco permanece.
  const [loaded, setLoaded] = useState<{ page: number; result: NominalResult }>();
  const result = loaded?.result;
  const loadingPage = Boolean(loaded && loaded.page !== page);
  const [error, setError] = useState<Error>();
  const [attempt, setAttempt] = useState(0);
  const { cnes, ine } = team;
  const isCvat = Boolean(code?.startsWith("CVAT"));
  const isCarePractices = isCarePracticeNominalCode(code);
  const practiceDefById = new Map(getIndicatorPractices(code).map(def => [def.id, def]));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (person: string) => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(person)) next.delete(person); else next.add(person);
    return next;
  });

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ cnes, ine, page: String(page) });
    if (code) {
      params.set("code", code);
      params.set("month", month);
      if (contribution) params.set("contribution", contribution);
      if (practice) params.set("practice", practice);
      if (cohortStage) params.set("cohortStage", cohortStage);
      if (search) params.set("search", search);
      if (area) params.set("area", area);
      if (isCvat && territorialFilter && territorialFilter !== "all") params.set("territorialFilter", territorialFilter);
      if (isCvat && careLine && careLine !== "all") params.set("careLine", careLine);
    }
    setError(undefined);
    pecJson<NominalResult>(code ? "contributions" : "roster", params, controller.signal)
      .then(data => { if (!controller.signal.aborted) setLoaded({ page, result: data }); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure); });
    return () => controller.abort();
  }, [attempt, cnes, ine, month, page, code, contribution, practice, cohortStage, search, area, isCvat, territorialFilter, careLine]);

  // Se a nova página desabilitou o botão que tinha o foco (primeira ou última página), o foco vai para a legenda da tabela.
  const captionRef = useRef<HTMLTableCaptionElement>(null);
  const paged = useRef(false);
  useEffect(() => {
    if (!paged.current) return;
    paged.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || (active instanceof HTMLButtonElement && active.disabled)) captionRef.current?.focus();
  }, [loaded]);
  const goTo = (next: number) => {
    if (loadingPage) return;
    paged.current = true;
    setPage(next);
  };

  if (error) {
    if (error instanceof PecHttpError && error.status === 412) {
      return <PecErrorNotice error={error} tone="neutral" title="Fonte insuficiente para esta competência" />;
    }
    return <PecErrorNotice error={error} onRetry={() => setAttempt(attempt + 1)} />;
  }
  if (!result) return <TableSkeleton rows={6} columns={isCvat ? 7 : isCarePractices ? 6 : 4} label="Consultando o PEC local…" />;
  if (result.rows.length === 0 && page === 1 && !loadingPage) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        {code ? "Nenhum registro encontrado nesse recorte." : "Nenhum cidadão ativo vinculado a esta equipe."}
      </p>
    );
  }

  const countedOnPage = result.rows.filter(row => {
    const num = row.numerator ?? 0;
    const den = row.denominator ?? 0;
    return isCarePractices ? (den > 0 && num >= den) : num > 0;
  }).length;
  const pendingOnPage = result.rows.length - countedOnPage;
  const priorityOnPage = result.rows.filter(row => row.priorityAge).length;
  const totalCount = result.total ?? result.rows.length;
  const scoreUnit = scoreUnitForIndicator(code);
  const effectiveTeamType = result.teamType ?? (result.eapAutoCredit ? "76" : team.typeCode);

  return (
    <div className="space-y-4">
      {code && (
        // Uma faixa só, sem cartões: o total vale para o recorte inteiro; os demais contam só a página exibida.
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-muted/70 px-4 py-3 sm:grid-cols-4">
          <div>
            <dt className="text-xs font-semibold text-muted-foreground">Total no recorte</dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums text-foreground">{formatPecNumber.format(totalCount)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><CheckCircle2 className="size-3.5 shrink-0 text-status-ok-text" aria-hidden="true" />{isCarePractices ? "Completos nesta página" : "Atendidos nesta página"}</dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums text-status-ok-text">{formatPecNumber.format(countedOnPage)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Clock3 className="size-3.5 shrink-0 text-destructive-text" aria-hidden="true" />{isCarePractices ? "Com pendências nesta página" : "Pendentes nesta página"}</dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums text-destructive-text">{formatPecNumber.format(pendingOnPage)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted-foreground">
              {isCvat ? "Faixa prioritária (<5 ou 60+) nesta página" : "Exibidos nesta página"}
            </dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
              {formatPecNumber.format(isCvat ? priorityOnPage : result.rows.length)}
            </dd>
          </div>
        </dl>
      )}
      {isCvat && result.axisSummary && (
        <div className="space-y-2 rounded-xl border bg-card p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              Classificação em dois eixos no recorte inteiro ({formatPecNumber.format(result.axisSummary.totalInScope)} cidadãos)
            </span>
            <span className="text-muted-foreground">
              Eixo A (Vínculo/Cadastro) e Eixo B (Linhas C2–C7, multi-etiquetas) são independentes.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-muted/60 px-2.5 py-2">
              <p className="text-muted-foreground">Eixo A · Em dia e acompanhados</p>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-status-ok-text">
                {formatPecNumber.format(result.axisSummary.axisA.updatedTracked)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/60 px-2.5 py-2">
              <p className="text-muted-foreground">Eixo A · Cadastro OK, acomp. pendente</p>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-status-warn-text">
                {formatPecNumber.format(result.axisSummary.axisA.updatedUntracked)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/60 px-2.5 py-2">
              <p className="text-muted-foreground">Eixo B · Com linha C2–C7 (com pendência)</p>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                {formatPecNumber.format(result.axisSummary.axisB.withCareLine)}
                <span className="ml-1 font-normal text-destructive-text">
                  ({formatPecNumber.format(result.axisSummary.axisB.withPendingCareLine)} pend.)
                </span>
              </p>
            </div>
            <div className="rounded-lg bg-muted/60 px-2.5 py-2">
              <p className="text-muted-foreground">
                {result.axisSummary.axisB.undeterminedDueToSource > 0
                  ? "Eixo B · Fonte indisponível / sem CI"
                  : "Eixo B · Sem linha C2–C7 observada (CI válido)"}
              </p>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                {result.axisSummary.axisB.undeterminedDueToSource > 0
                  ? formatPecNumber.format(result.axisSummary.axisB.undeterminedDueToSource)
                  : formatPecNumber.format(result.axisSummary.axisB.withoutObservedCareLineWithCi)}
                {result.axisSummary.axisB.insufficientCiEvidence > 0 && (
                  <span className="ml-1.5 font-normal text-status-warn-text">
                    · {formatPecNumber.format(result.axisSummary.axisB.insufficientCiEvidence)} sem CI
                  </span>
                )}
              </p>
            </div>
          </div>
          {result.axisSummary.axisB.authorized && (
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
              <span>Linhas observadas no recorte:</span>
              {CARE_LINE_CODES.map(c => (
                <span key={c}><strong className="text-foreground">{c}</strong>: {formatPecNumber.format(result.axisSummary!.axisB.byLine[c] ?? 0)}</span>
              ))}
            </p>
          )}
          {result.axisSummary.axisB.unavailableLines.length > 0 && (
            <p role="status" className="flex items-start gap-1.5 rounded-md border border-status-warn/60 bg-status-warn/10 px-2.5 py-1.5 text-status-warn-text">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Linhas sem avaliação completa neste recorte ({result.axisSummary.axisB.unavailableLines.map(item => item.code).join(", ")}):{" "}
                {result.axisSummary.axisB.unavailableLines[0]?.reason ?? "Fonte clínica ou permissão indisponível."} Nesses casos o cidadão nunca é classificado como “não elegível”.
              </span>
            </p>
          )}
        </div>
      )}
      {effectiveTeamType === "76" && isCarePractices && code !== "C7" && (
        <p role="note" className="flex items-start gap-2 rounded-lg border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>Equipe eAP (tipo 76): as práticas de visita recebem crédito normativo integral sem exigência ou criação de evento de visita no PEC.</span>
        </p>
      )}
      {code === "C7" && (
        <div role="note" className="flex items-start gap-2 rounded-lg border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-1">
            <p>Reconciliação C7: cada linha mostra práticas atendidas / aplicáveis da mulher. O resultado do indicador no card usa os pesos 20/30/30/20 sobre o total de cada prática (A: 20%, B: 30%, C: 30%, D: 20%), nunca média simples da lista. Filtre por Boa prática (A–D) para conferir os totais de cada prática.</p>
            {result.practiceSummary && (
              <p className="font-medium tabular-nums text-foreground">
                Totais por prática no recorte:{" "}
                {(["A", "B", "C", "D"] as const).map((key, idx) => {
                  const s = result.practiceSummary![key];
                  return `${idx > 0 ? " · " : ""}${key} (${s.weight}%): ${formatPecNumber.format(s.met)}/${formatPecNumber.format(s.eligible)}`;
                }).join("")}
              </p>
            )}
          </div>
        </div>
      )}
      {/* @container: o detalhe da linha (cvat-row-detail) fica preso à largura visível desta caixa, não à da janela. */}
      <ScrollCue fade={!isCvat}>
      <div className="@container rounded-xl border" aria-busy={loadingPage || undefined}>
        <Table>
          <TableCaption ref={captionRef} tabIndex={-1} className="pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {code ? `Contribuições de ${code} · ${formatCompetence(month)} · ${formatPecNumber.format(totalCount)} registro(s)` : "Cadastro atual da equipe"}
          </TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/80">
              <TableHead>Cidadão</TableHead>
              <TableHead>Nascimento / Idade</TableHead>
              <TableHead>Microárea</TableHead>
              {isCarePractices && <TableHead>Boas práticas (checklist)</TableHead>}
              {isCvat && (
                <>
                  <TableHead>Eixo A · Vínculo / Cadastro</TableHead>
                  <TableHead>Eixo B · Linhas de Cuidado (C2–C7)</TableHead>
                  <TableHead>Acompanhamento / Motivo</TableHead>
                </>
              )}
              {code && <TableHead>Situação</TableHead>}
              {code && (
                <TableHead className="whitespace-nowrap text-right">
                  {isCarePractices ? (code === "C7" ? "Práticas (atend./aplic.)" : scoreUnit === "points" ? "Pontuação" : "Práticas") : "Num / Den"}
                </TableHead>
              )}
              {isCvat && <TableHead className="sticky right-0 z-10 border-l bg-muted text-right">Detalhes</TableHead>}
              {isCarePractices && <TableHead className="sticky right-0 z-10 border-l bg-muted text-right">Detalhes</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.map((row, index) => {
              const age = computeAge(row.birthDate, month);
              const ageLabel = formatAgeLabel(row.birthDate, month, code);
              const reason = cvatDiagnosis(code, row);
              const num = row.numerator ?? 0;
              const den = row.denominator ?? 0;
              const isComplete = isCarePractices ? (den > 0 && num >= den) : num > 0;
              const isPartial = isCarePractices && den > 0 && num > 0 && num < den;
              const statusLabel = isComplete
                ? (isCarePractices ? "Completo" : "Critério atendido")
                : isPartial
                  ? "Parcial"
                  : den === 0
                    ? "Somente numerador"
                    : "Pendente";
              const statusClass = isComplete
                ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
                : isPartial
                  ? "border-status-warn/70 bg-status-warn/15 text-status-warn-text"
                  : den === 0
                    ? "border-border bg-muted text-muted-foreground"
                    : "border-status-danger/35 bg-status-danger/10 text-destructive-text";
              const StatusIcon = isComplete ? CheckCircle2 : isPartial ? AlertTriangle : den === 0 ? Info : Clock3;
              const rowKey = row.person ?? `${row.name}#${index}`;
              const open = expanded.has(rowKey);
              const detailId = `cvat-detail-${row.person ?? index}`;
              const columns = 3 + (isCarePractices ? 2 : 0) + (isCvat ? 3 : 0) + (code ? 2 : 0) + (isCvat ? 1 : 0);
              const visiblePractices = (row.practices ?? []).filter(item => item.status !== "not_applicable");
              const pct = den > 0 ? Math.min(100, Math.round((num / den) * 100)) : 0;
              const barTone = isComplete ? "bg-status-ok" : isPartial ? "bg-status-warn" : "bg-status-danger";
              return (
                <Fragment key={`${row.person ?? row.name}-${index}`}>
                <TableRow>
                  <TableCell className="min-w-[200px] whitespace-normal">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{row.name}</span>
                      {row.priorityAge && (
                        <Badge variant="warn">
                          Prioritário (&lt;5 ou 60+)
                        </Badge>
                      )}
                      {cohortStageBadge(row.cohortStage, row.trimesterStage)}
                    </div>
                    {row.motherName && (
                      <p className="mt-0.5 text-xs text-muted-foreground">Mãe: {row.motherName}</p>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm tabular-nums text-foreground">
                    <span>{formatDateBr(row.birthDate)}</span>
                    {(ageLabel || age !== null) && (
                      <span className="block text-xs text-muted-foreground">{ageLabel ?? `${age} anos`}</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant="outline" className="border-input bg-muted font-medium text-foreground">
                      {formatMicroArea(row.microArea)}
                    </Badge>
                  </TableCell>
                  {isCarePractices && (
                    <TableCell className="min-w-[300px] whitespace-normal">
                      {visiblePractices.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {visiblePractices.map(item => (
                            <PracticePill
                              key={item.id}
                              item={item}
                              highlighted={practice === item.id}
                              eapAutoCredit={isEapAutoCreditedPractice(item, practiceDefById.get(item.id), effectiveTeamType)}
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem práticas aplicáveis</span>
                      )}
                    </TableCell>
                  )}
                  {isCvat && (
                    <>
                      <TableCell className="min-w-[240px] whitespace-normal">
                        <div className="flex flex-col gap-1">
                          <TerritorialAxisBadge code={row.territorialAxis?.code} />
                          <FormStatusPill label="CI" date={row.individualDate} current={row.individualCurrent} />
                          <FormStatusPill label="CDT" date={row.householdDate} current={row.householdCurrent} />
                        </div>
                      </TableCell>
                      <TableCell className="min-w-[230px] whitespace-normal">
                        <CareLineTagsCell row={row} month={month} cnes={cnes} ine={ine} />
                      </TableCell>
                      <TableCell className="min-w-[220px] whitespace-normal text-xs text-foreground">
                        <p className="font-medium text-foreground">{reason}</p>
                        <p className="mt-1 text-muted-foreground">
                          Contatos (12m): <strong className="tabular-nums text-foreground">{row.contactsCount ?? 0}</strong>
                          {row.lastContactDate ? ` · Último em ${formatDateBr(row.lastContactDate)}` : ""}
                        </p>
                      </TableCell>
                    </>
                  )}
                  {code && (
                    <TableCell className="whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusClass}`}>
                        <StatusIcon className="size-3.5" aria-hidden="true" />
                        {statusLabel}
                      </span>
                    </TableCell>
                  )}
                  {code && (
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-foreground">
                      {isCarePractices ? (
                        <div className="inline-flex flex-col items-end gap-1">
                          <span>
                            {formatPecNumber.format(num)} / {formatPecNumber.format(den)} {scoreUnit === "points" ? "pts" : "prát."}
                          </span>
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className={`h-full ${barTone}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      ) : (
                        <>{formatPecNumber.format(num)} / {formatPecNumber.format(den)}</>
                      )}
                    </TableCell>
                  )}
                  {isCvat && (
                    <TableCell className="sticky right-0 z-10 whitespace-nowrap border-l bg-card text-right">
                      {row.person && (
                        <Button
                          type="button" size="sm" variant="ghost"
                          aria-expanded={open} aria-controls={detailId}
                          aria-label={`${open ? "Ocultar" : "Ver"} detalhes de ${row.name}`}
                          onClick={() => toggle(rowKey)}
                          className="text-primary max-sm:min-h-11"
                        >
                          {open ? <ChevronUp className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />} {open ? "Ocultar" : "Ver detalhes"}
                        </Button>
                      )}
                    </TableCell>
                  )}
                  {isCarePractices && (
                    <TableCell className="sticky right-0 z-10 whitespace-nowrap border-l bg-card text-right">
                      <Button
                        type="button" size="sm" variant="ghost"
                        aria-expanded={open} aria-controls={detailId}
                        aria-label={`${open ? "Ocultar" : "Ver"} pendências de ${row.name}`}
                        onClick={() => toggle(rowKey)}
                        className="text-primary max-sm:min-h-11"
                      >
                        {open ? <ChevronUp className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />} {open ? "Ocultar" : "Ver pendências"}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
                {open && (row.person || isCarePractices) && (
                  <TableRow className="bg-muted/60 hover:bg-muted/60">
                    <TableCell colSpan={columns} className="whitespace-normal p-0">
                      {isCarePractices && code
                        ? <CareRowDetail id={detailId} code={code} row={row} team={team} month={month} />
                        : row.person ? <CvatRowDetail team={team} month={month} person={row.person} id={detailId} /> : null}
                    </TableCell>
                  </TableRow>
                )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
      </ScrollCue>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span className="tabular-nums" aria-live="polite">
          {loadingPage
            ? `Carregando a página ${page}…`
            : `Exibindo ${formatPecNumber.format(result.rows.length)} de ${formatPecNumber.format(totalCount)} registro(s)`}
        </span>
        <div className="flex items-center gap-3">
          {/* Durante o carregamento o botão fica aria-disabled (não disabled) para não perder o foco do teclado. */}
          <Button type="button" size="sm" variant="outline" className="max-sm:min-h-11" disabled={page === 1}
            aria-disabled={loadingPage || undefined} onClick={() => goTo(page - 1)}>
            <ChevronLeft className="size-4" aria-hidden="true" /> Anterior
          </Button>
          <span className="tabular-nums">Página {page}</span>
          <Button type="button" size="sm" variant="outline" className="max-sm:min-h-11" disabled={!loadingPage && !result.hasNextPage}
            aria-disabled={loadingPage || undefined} onClick={() => goTo(page + 1)}>
            Próxima <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function NominalTable({
  team,
  month,
  code,
  contribution,
  summary,
  initialPractice = "",
  practiceSelectionVersion = 0,
  initialContribution,
  lockedPractice = false,
}: {
  team: PecTeam;
  month: string;
  code?: NominalMetricCode;
  contribution?: ContributionFilter;
  summary?: NominalSummary;
  initialPractice?: string;
  practiceSelectionVersion?: number;
  initialContribution?: ContributionFilter;
  lockedPractice?: boolean;
}) {
  const { user } = useAuth();
  const canExport = hasPermission(user, "feature:reports-export");
  const exportScopeId = useId();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [areaInput, setAreaInput] = useState("");
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [territorialFilter, setTerritorialFilter] = useState<TerritorialAxisFilter>("all");
  const [careLine, setCareLine] = useState<CareLineFilter>("all");
  const [cohortStage, setCohortStage] = useState("");
  const [practice, setPractice] = useState(initialPractice);
  const [localContribution, setLocalContribution] = useState<ContributionFilter | "">(initialContribution ?? "");
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ tone: "ok" | "warn" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    setPractice(initialPractice);
    setPage(1);
  }, [initialPractice, practiceSelectionVersion]);

  const isCvatCode = Boolean(code?.startsWith("CVAT"));
  const isCarePractices = isCarePracticeNominalCode(code);
  const practiceOptions = getIndicatorPractices(code);
  const activeContribution = contribution ?? (localContribution || undefined);
  const activePractice = isCarePractices && practice ? practice : undefined;

  async function handleExportCsv() {
    if (!code || !canExport || exporting) return;
    setExporting(true);
    setExportNotice(null);
    try {
      const allRows: Array<NominalRowItem & { batchTeamType?: string | null }> = [];
      let currentPage = 1;
      let hasNext = true;
      while (hasNext && currentPage <= 100) {
        const params = new URLSearchParams({
          cnes: team.cnes, ine: team.ine, month, code, page: String(currentPage), export: "csv",
        });
        if (activeContribution) params.set("contribution", activeContribution);
        if (activePractice) params.set("practice", activePractice);
        if ((code === "C2" || code === "C3") && cohortStage) params.set("cohortStage", cohortStage);
        if (search) params.set("search", search);
        if (area) params.set("area", area);
        if (isCvatCode && territorialFilter !== "all") params.set("territorialFilter", territorialFilter);
        if (isCvatCode && careLine !== "all") params.set("careLine", careLine);
        const batch = await fetchContributionsCsvPage(params);
        const batchTeamType = batch.teamType ?? (batch.eapAutoCredit ? "76" : team.typeCode);
        allRows.push(...batch.rows.map(row => ({ ...row, batchTeamType })));
        hasNext = batch.hasNextPage;
        currentPage += 1;
      }
      if (allRows.length === 0) {
        setExportNotice({ tone: "info", text: "Nenhum registro encontrado no recorte filtrado para exportar." });
        return;
      }
      const isCvat = code.startsWith("CVAT");
      const headers = [
        "Cidadão", "Nome da mãe", "Nascimento", "Idade", "Microárea", "Prioritário",
        ...(isCarePractices ? practiceOptions.map(option => option.shortLabel) : []),
        ...(isCvat ? ["Eixo A (Vínculo)", "Eixo B (Linhas C2-C7)", "Evidência clínica", "CI em dia", "Data CI", "CDT em dia", "Data CDT", "Contatos 12m", "Último contato", "Motivo"] : []),
        "Situação", "Numerador", "Denominador",
      ];
      const lines = [
        headers.map(csvCell).join(";"),
        ...allRows.map(row => {
          const age = computeAge(row.birthDate, month);
          const num = row.numerator ?? 0;
          const den = row.denominator ?? 0;
          const status = isCarePractices
            ? (den > 0 && num >= den ? "Completo" : num > 0 ? "Parcial" : "Pendente")
            : (num > 0 ? "Critério atendido" : den === 0 ? "Somente numerador" : "Pendente");
          const rowPracticeMap = new Map((row.practices ?? []).map(item => [item.id, item]));
          const cols: Array<string | number | null | undefined> = [
            row.name,
            row.motherName ?? "",
            formatDateBr(row.birthDate),
            age ?? "",
            formatMicroArea(row.microArea),
            row.priorityAge ? "Sim" : "Não",
            ...(isCarePractices ? practiceOptions.map(option => {
              const item = rowPracticeMap.get(option.id);
              const itemStatus = item?.status ?? "pending";
              const eapCredit = item ? isEapAutoCreditedPractice(item, option, row.batchTeamType) : false;
              return practiceDisplayText(itemStatus, eapCredit);
            }) : []),
            ...(isCvat ? [
              row.territorialAxis?.label ?? "",
              (row.careLines ?? []).map(tag => `${tag.code}:${CARE_LINE_STATE_LABELS[tag.state]}(${tag.numerator}/${tag.denominator})`).join(" | ") || "Nenhuma linha observada",
              row.clinicalEvidence === "insufficient_evidence_missing_ci"
                ? "Evidência insuficiente (sem CI)"
                : row.clinicalEvidence === "source_unavailable"
                  ? "Fonte clínica indisponível/restrita"
                  : row.clinicalEvidence === "no_observed_line_with_ci"
                    ? "Sem linha C2-C7 com CI válido"
                    : "Linhas verificadas",
              row.individualCurrent ? "Sim" : "Não",
              formatDateBr(row.individualDate),
              row.householdCurrent ? "Sim" : "Não",
              formatDateBr(row.householdDate),
              row.contactsCount ?? "",
              formatDateBr(row.lastContactDate),
              cvatDiagnosis(code, row) ?? "",
            ] : []),
            status,
            num,
            den,
          ];
          return cols.map(csvCell).join(";");
        }),
      ];
      const blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `contribuicoes-${code.toLowerCase()}-${team.ine}-${month}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      if (hasNext) {
        setExportNotice({
          tone: "warn",
          text: "Exportação limitada às primeiras 5.000 linhas do resultado filtrado. Use os filtros de situação, busca ou microárea para exportar o restante.",
        });
      } else {
        setExportNotice({
          tone: "ok",
          text: `CSV exportado com ${formatPecNumber.format(allRows.length)} registro(s) de todo o resultado filtrado.`,
        });
      }
    } catch (failure) {
      const tone = failure instanceof PecHttpError && failure.status === 412 ? "info" : "error";
      setExportNotice({ tone, text: failure instanceof Error ? failure.message : "Não foi possível exportar o CSV. Tente novamente." });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="overflow-hidden shadow-none">
      <div className="sb360-ribbon h-1 w-full" aria-hidden="true" />
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{code ? "Contribuições nominais" : "Cidadãos vinculados"}</CardTitle>
            {code && (
              <Badge variant="info">
                {code} · {INDICATOR_NAMES[code]}
              </Badge>
            )}
          </div>
          <CardDescription className="mt-1">
            {team.name} · CNES <span className="tabular-nums">{team.cnes}</span> · Competência {formatCompetence(month)}
            {summary?.numerator !== undefined && summary?.denominator !== undefined && (
              <> · Resultado: <strong className="tabular-nums">{formatPecNumber.format(summary.numerator)} / {formatPecNumber.format(summary.denominator)}</strong>
                {summary.value !== undefined ? ` (${formatPecNumber.format(summary.value)}%)` : ""}
              </>
            )}
          </CardDescription>
        </div>
        {code && canExport && (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-sm:min-h-11"
              disabled={exporting}
              aria-describedby={exportScopeId}
              onClick={() => void handleExportCsv()}
            >
              <Download className="size-4" aria-hidden="true" />
              {exporting ? "Exportando…" : "Exportar CSV"}
            </Button>
            <span id={exportScopeId} className="text-xs text-muted-foreground">
              Exporta todo o resultado filtrado (até 5.000 linhas).
            </span>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {exportNotice && (() => {
          const NoticeIcon = exportNotice.tone === "ok"
            ? CheckCircle2
            : exportNotice.tone === "warn"
              ? AlertTriangle
              : exportNotice.tone === "error"
                ? XCircle
                : Info;
          const noticeClass = exportNotice.tone === "ok"
            ? "border-status-ok/40 bg-status-ok/10 text-status-ok-text"
            : exportNotice.tone === "warn"
              ? "border-status-warn/70 bg-status-warn/15 text-status-warn-text"
              : exportNotice.tone === "error"
                ? "border-status-danger/35 bg-card text-destructive-text"
                : "border-primary/25 bg-accent text-primary";
          return (
            <p role={exportNotice.tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${noticeClass}`}>
              <NoticeIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{exportNotice.text}</span>
            </p>
          );
        })()}
        {code && (
          <form
            className="flex flex-wrap items-end gap-3 rounded-xl bg-muted/70 p-3"
            onSubmit={event => {
              event.preventDefault();
              setSearch(searchInput.trim());
              // "FA" e "unknown" têm grafia fixa no servidor; só os dois dígitos da microárea passam como estão.
              const value = areaInput.trim();
              setArea(/^fa$/i.test(value) ? "FA" : /^unknown$/i.test(value) ? "unknown" : value);
              setPage(1);
            }}
          >
            <label className="min-w-0 flex-1 basis-full space-y-1 text-xs font-semibold text-muted-foreground sm:basis-56">
              Buscar cidadão ou mãe
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={searchInput}
                  onChange={event => setSearchInput(event.target.value)}
                  placeholder="Nome do cidadão ou da mãe…"
                  maxLength={90}
                  className="bg-card pl-8 font-normal text-foreground max-sm:min-h-11"
                />
              </div>
            </label>
            {isCarePractices && !lockedPractice && practiceOptions.length > 0 && (
              <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-56">
                Boa prática
                <select
                  value={practice}
                  onChange={event => {
                    setPractice(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
                >
                  <option value="">Todas as práticas</option>
                  {practiceOptions.map(option => (
                    <option key={option.id} value={option.id}>{option.shortLabel}</option>
                  ))}
                </select>
              </label>
            )}
            {(code === "C2" || code === "C3") && (
              <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-56">
                Estágio da coorte
                <select
                  value={cohortStage}
                  onChange={event => {
                    setCohortStage(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
                >
                  <option value="">Todos os estágios</option>
                  {code === "C2" ? (
                    <>
                      <option value="ongoing">Monitoramento (em curso)</option>
                      <option value="completed">Coorte encerrada (2 anos)</option>
                    </>
                  ) : (
                    <>
                      <option value="ongoing">Pré-natal em curso</option>
                      <option value="trimester_1">1º trimestre (DUM válida)</option>
                      <option value="trimester_2">2º trimestre (DUM válida)</option>
                      <option value="trimester_3">3º trimestre (DUM válida)</option>
                      <option value="ongoing_no_dum">Em acompanhamento (DUM pendente)</option>
                      <option value="postpartum">Puerpério (D42)</option>
                      <option value="completed">Coorte encerrada</option>
                    </>
                  )}
                </select>
              </label>
            )}
            {isCarePractices && contribution === undefined && (
              <label className="w-44 space-y-1 text-xs font-semibold text-muted-foreground">
                Situação
                <select
                  value={localContribution}
                  onChange={event => {
                    setLocalContribution(event.target.value as ContributionFilter | "");
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
                >
                  <option value="">Todos</option>
                  <option value="pending">Com pendências</option>
                  <option value="counted">Completos</option>
                </select>
              </label>
            )}
            {isCvatCode && (
              <>
                <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-56">
                  Eixo A · Vínculo / Cadastro
                  <select
                    value={territorialFilter}
                    onChange={event => {
                      setTerritorialFilter(event.target.value as TerritorialAxisFilter);
                      setPage(1);
                    }}
                    className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
                  >
                    <option value="all">Todas as situações territoriais</option>
                    <option value="tracked">Cadastro OK e acompanhado</option>
                    <option value="untracked">Cadastro OK, acomp. pendente</option>
                    <option value="outdated">Cadastro ausente/defasado (&gt;24m)</option>
                  </select>
                </label>
                <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-60">
                  Eixo B · Linha de Cuidado
                  <select
                    value={careLine}
                    onChange={event => {
                      setCareLine(event.target.value as CareLineFilter);
                      setPage(1);
                    }}
                    className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
                  >
                    <option value="all">Todas as linhas</option>
                    <option value="with_care">Com linha C2–C7 elegível</option>
                    <option value="pending_care">Com pendência em C2–C7</option>
                    <option value="only_territorial">Sem linha C2–C7 observada (CI válido)</option>
                    <option value="insufficient">Evidência insuficiente (sem CI)</option>
                    {CARE_LINE_CODES.map(c => (
                      <option key={c} value={c as CareLineCode}>Apenas elegíveis em {c}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="w-36 space-y-1 text-xs font-semibold text-muted-foreground">
              Microárea
              <Input
                value={areaInput}
                onChange={event => setAreaInput(event.target.value)}
                placeholder="Ex. 01 ou FA"
                pattern="([0-9]{2}|[Ff][Aa]|unknown)?"
                maxLength={7}
                className="bg-card font-normal text-foreground max-sm:min-h-11"
              />
            </label>
            <Button type="submit" size="sm" className="max-sm:min-h-11">Filtrar lista</Button>
            {(search || area || searchInput || areaInput || cohortStage || territorialFilter !== "all" || careLine !== "all" || (!lockedPractice && practice !== initialPractice) || (contribution === undefined && localContribution !== (initialContribution ?? ""))) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="max-sm:min-h-11"
                onClick={() => {
                  setSearchInput("");
                  setAreaInput("");
                  setSearch("");
                  setArea("");
                  setCohortStage("");
                  setTerritorialFilter("all");
                  setCareLine("all");
                  if (!lockedPractice) setPractice(initialPractice);
                  if (contribution === undefined) setLocalContribution(initialContribution ?? "");
                  setPage(1);
                }}
              >
                <FilterX className="size-4" aria-hidden="true" /> Limpar
              </Button>
            )}
          </form>
        )}
        <NominalRows
          key={`${search}/${area}/${cohortStage}/${territorialFilter}/${careLine}/${activeContribution ?? ""}/${activePractice ?? ""}`}
          {...{ team, month, code, contribution: activeContribution, practice: activePractice, cohortStage: (code === "C2" || code === "C3") ? (cohortStage || undefined) : undefined, search, area, territorialFilter: isCvatCode ? territorialFilter : undefined, careLine: isCvatCode ? careLine : undefined, page, setPage }}
        />
      </CardContent>
    </Card>
  );
}
