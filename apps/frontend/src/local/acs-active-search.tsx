import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, CheckCircle2, ClipboardCheck, ClipboardPlus, Clock3,
  Download, FilterX, Home, Info, Search, Stethoscope, Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { shiftApsCompetence } from "@shared/aps-competence";
import {
  ACTIVE_SEARCH_ACTION_LABELS,
  type ActiveSearchActionKind,
  type ActiveSearchOriginKind,
} from "@shared/acs-active-search";
import { CARE_LINE_CODES, type CareLineCode } from "@shared/territorial-classification";
import { csvCell } from "@shared/local-csv";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SectionSkeleton } from "@/components/loading/skeletons";
import type { loadAcsActiveSearch } from "../../../backend/local/acs-active-search";
import type { loadAcsDirectory } from "../../../backend/local/acs-visits";
import { formatPecNumber, pecJson } from "./pec";
import { CompetenceSelect, ErrorBlock, formatCompetence, ModuleHeader, touchTarget } from "./modules-ui";

type Directory = Awaited<ReturnType<typeof loadAcsDirectory>>;
type ActiveSearchResult = Awaited<ReturnType<typeof loadAcsActiveSearch>>;

const formatDateBr = (iso: string | null | undefined) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "—";

const formatArea = (area: string | null | undefined) => {
  if (!area) return "Não informada";
  if (area === "FA") return "Fora de área";
  if (area === "unknown") return "Não informada";
  return `MA ${area}`;
};

function actionTone(kind: ActiveSearchActionKind) {
  switch (kind) {
    case "visit":
      return "border-status-danger/35 bg-status-danger/10 text-destructive-text";
    case "registry_review":
      return "border-status-warn/70 bg-status-warn/15 text-status-warn-text";
    case "clinical_referral":
      return "border-primary/25 bg-accent text-primary";
    case "guidance":
      return "border-border bg-muted text-foreground";
  }
}

function ActionIcon({ kind }: { kind: ActiveSearchActionKind }) {
  switch (kind) {
    case "visit": return <Home className="size-3.5 shrink-0" aria-hidden="true" />;
    case "registry_review": return <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />;
    case "clinical_referral": return <Stethoscope className="size-3.5 shrink-0" aria-hidden="true" />;
    case "guidance": return <Info className="size-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function AcsActiveSearchWorkspace({ directory }: { directory: Directory }) {
  const { user } = useAuth();
  const canExport = hasPermission(user, "feature:reports-export");
  const queryClient = useQueryClient();
  const exportScopeId = useId();
  const primaryTeams = directory.teams.filter(team => team.typeCode === "70" || team.typeCode === "76");
  const initialTeam = primaryTeams[0];
  const prevClosedMonth = shiftApsCompetence(directory.today.slice(0, 7), -1);
  const maxClosedMonth = [directory.maxMonth, prevClosedMonth].sort()[0] ?? directory.defaultMonth;

  const [teamKey, setTeamKey] = useState(initialTeam ? `${initialTeam.cnes}:${initialTeam.ine}` : "");
  const [month, setMonth] = useState(() => {
    const candidate = [directory.defaultMonth, maxClosedMonth].sort()[0] ?? maxClosedMonth;
    return candidate < directory.minMonth ? directory.minMonth : candidate;
  });
  const [actionKind, setActionKind] = useState<ActiveSearchActionKind | "all">("all");
  const [source, setSource] = useState<ActiveSearchOriginKind | "all">("all");
  const [line, setLine] = useState<CareLineCode | "all">("all");
  const [areaInput, setAreaInput] = useState("");
  const [area, setArea] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [taskStatus, setTaskStatus] = useState<"all" | "uncreated" | "open" | "completed">("all");
  const [page, setPage] = useState(1);

  const selectedTeam = primaryTeams.find(t => `${t.cnes}:${t.ine}` === teamKey) ?? primaryTeams[0];

  const queryParams = selectedTeam ? new URLSearchParams({
    cnes: selectedTeam.cnes,
    ine: selectedTeam.ine,
    month,
    page: String(page),
    actionKind,
    source,
    line,
    taskStatus,
    ...(area ? { area } : {}),
    ...(search ? { search } : {}),
  }) : null;

  const query = useQuery({
    queryKey: ["acs-active-search", selectedTeam?.cnes, selectedTeam?.ine, month, page, actionKind, source, line, area, search, taskStatus],
    queryFn: ({ signal }) => pecJson<ActiveSearchResult>("acs/active-search", queryParams!, signal),
    enabled: Boolean(selectedTeam && queryParams),
    retry: false,
    staleTime: 30_000,
  });

  const taskMutation = useMutation({
    mutationFn: async (payload: { token: string; status: "open" | "completed" }) => {
      const res = await fetch("/api/local/acs/active-search/task", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null) as { message?: string } | null;
        throw new Error(err?.message ?? "Não foi possível atualizar a tarefa local.");
      }
      return res.json();
    },
    onSuccess: (_data, vars) => {
      toast.success(vars.status === "completed" ? "Busca ativa marcada como concluída." : "Tarefa local registrada para acompanhamento.");
      void queryClient.invalidateQueries({ queryKey: ["acs-active-search"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function exportCsv(data: ActiveSearchResult) {
    if (!canExport || data.rows.length === 0 || !selectedTeam) return;
    const headers = [
      "Cidadão", "Nascimento", "Mãe", "Microárea cadastral", "Microárea última visita", "Divergência microárea",
      "Ação recomendada", "Motivos consolidados", "Última visita", "Desfecho última visita",
      "Profissional última visita", "Responsável territorial", "Tarefa local",
    ];
    const lines = [
      headers.map(csvCell).join(";"),
      ...data.rows.map(row => [
        row.name,
        formatDateBr(row.birthDate),
        row.motherName ?? "",
        formatArea(row.registryMicroArea),
        formatArea(row.lastVisitMicroArea),
        row.areaDivergence ? "Sim" : "Não",
        row.primaryActionLabel,
        row.reasons.map(r => `${r.code}: ${r.detail}`).join(" | "),
        formatDateBr(row.lastVisitDate),
        row.lastVisitOutcome ?? "",
        row.lastVisitProfessional ?? "",
        row.territorialResponsible ?? "Não atribuído isoladamente na fonte",
        row.taskStatus === "completed" ? "Concluída" : row.taskStatus === "open" ? "Em aberto" : "Sem tarefa",
      ].map(csvCell).join(";")),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `busca-ativa-acs-${selectedTeam.ine}-${month}-p${data.page}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  if (!selectedTeam) {
    return (
      <Card className="shadow-none">
        <CardContent className="p-6 text-sm text-muted-foreground">
          Nenhuma equipe eSF ou eAP ativa disponível para busca ativa territorial no PEC.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">Busca ativa territorial consolidada</CardTitle>
              <CardDescription>
                Um registro único por cidadão unindo pendências de C2–C7, CVAT e inconsistências cadastrais sem alterar o PEC.
              </CardDescription>
            </div>
            <Link to={`/vinculos?cnes=${selectedTeam.cnes}&ine=${selectedTeam.ine}&month=${month}`}
              className="text-sm font-medium text-primary underline underline-offset-4">
              Abrir Vínculos em dois eixos
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap items-end gap-3 rounded-xl bg-muted/70 p-3"
            onSubmit={event => {
              event.preventDefault();
              setSearch(searchInput.trim());
              const cleaned = areaInput.trim();
              setArea(/^fa$/i.test(cleaned) ? "FA" : /^unknown$/i.test(cleaned) ? "unknown" : cleaned);
              setPage(1);
            }}
          >
            <label className="min-w-[220px] flex-1 space-y-1 text-xs font-semibold text-muted-foreground">
              Equipe / Unidade
              <select
                value={`${selectedTeam.cnes}:${selectedTeam.ine}`}
                onChange={event => { setTeamKey(event.target.value); setPage(1); }}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
              >
                {primaryTeams.map(item => (
                  <option key={`${item.cnes}:${item.ine}`} value={`${item.cnes}:${item.ine}`}>
                    {item.unitName} · {item.name} ({item.typeCode === "76" ? "eAP" : "eSF"})
                  </option>
                ))}
              </select>
            </label>
            <div className="w-40">
              <CompetenceSelect value={month} min={directory.minMonth} max={maxClosedMonth} onChange={v => { setMonth(v); setPage(1); }} />
            </div>
            <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-48">
              Ação recomendada
              <select
                value={actionKind}
                onChange={event => { setActionKind(event.target.value as ActiveSearchActionKind | "all"); setPage(1); }}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
              >
                <option value="all">Todas as ações</option>
                {selectedTeam.typeCode !== "76" && <option value="visit">Visita domiciliar</option>}
                <option value="registry_review">Revisão cadastral</option>
                <option value="clinical_referral">Encaminhamento clínico</option>
                <option value="guidance">Orientação (exame/vacina)</option>
              </select>
            </label>
            <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-40">
              Origem
              <select
                value={source}
                onChange={event => { setSource(event.target.value as ActiveSearchOriginKind | "all"); setPage(1); }}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
              >
                <option value="all">Todas</option>
                <option value="care">Linhas C2–C7</option>
                <option value="cvat">CVAT (Acomp.)</option>
                <option value="registry">Cadastro / Área</option>
              </select>
            </label>
            <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-36">
              Linha clínica
              <select
                value={line}
                onChange={event => { setLine(event.target.value as CareLineCode | "all"); setPage(1); }}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
              >
                <option value="all">Todas</option>
                {CARE_LINE_CODES.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <label className="w-full space-y-1 text-xs font-semibold text-muted-foreground sm:w-40">
              Tarefa local
              <select
                value={taskStatus}
                onChange={event => { setTaskStatus(event.target.value as "all" | "uncreated" | "open" | "completed"); setPage(1); }}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
              >
                <option value="all">Todas</option>
                <option value="uncreated">Sem tarefa ainda</option>
                <option value="open">Em aberto</option>
                <option value="completed">Concluídas</option>
              </select>
            </label>
            <label className="w-28 space-y-1 text-xs font-semibold text-muted-foreground">
              Microárea
              <Input
                value={areaInput}
                onChange={event => setAreaInput(event.target.value)}
                placeholder="01 / FA"
                maxLength={7}
                className="bg-card font-normal text-foreground max-sm:min-h-11"
              />
            </label>
            <label className="min-w-[180px] flex-1 space-y-1 text-xs font-semibold text-muted-foreground">
              Cidadão ou mãe
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={searchInput}
                  onChange={event => setSearchInput(event.target.value)}
                  placeholder="Nome…"
                  maxLength={90}
                  className="bg-card pl-8 font-normal text-foreground max-sm:min-h-11"
                />
              </div>
            </label>
            <Button type="submit" size="sm" className={touchTarget}>Filtrar</Button>
            {(search || area || actionKind !== "all" || source !== "all" || line !== "all" || taskStatus !== "all") && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={touchTarget}
                onClick={() => {
                  setSearchInput(""); setAreaInput(""); setSearch(""); setArea("");
                  setActionKind("all"); setSource("all"); setLine("all"); setTaskStatus("all"); setPage(1);
                }}
              >
                <FilterX className="size-4" aria-hidden="true" /> Limpar
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {query.isPending && <SectionSkeleton />}
      {query.error && <ErrorBlock title="Não foi possível carregar a busca ativa unificada" error={query.error} onRetry={() => void query.refetch()} />}

      {query.data && (
        <div className="space-y-4">
          {query.data.scope.isEap && (
            <p role="note" className="flex items-start gap-2 rounded-lg border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>Equipe eAP (tipo 76): nenhuma pendência é convertida em visita domiciliar. Prioridades são exibidas como revisão cadastral, encaminhamento clínico ou orientação.</span>
            </p>
          )}
          {(!query.data.careAuthorized || query.data.careUnavailableLines.length > 0) && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-status-warn/60 bg-status-warn/10 px-3 py-2 text-xs text-status-warn-text">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {!query.data.careAuthorized
                  ? "Perfil sem acesso clínico às linhas C2–C7: listando pendências de vínculo (CVAT) e cadastro."
                  : `Linhas clínicas indisponíveis nesta competência: ${query.data.careUnavailableLines.map(l => l.code).join(", ")}.`}
              </span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Cidadãos únicos</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{formatPecNumber.format(query.data.summary.totalCitizens)}</p>
            </CardContent></Card>
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Visita domiciliar</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-destructive-text">{formatPecNumber.format(query.data.summary.byAction.visit)}</p>
            </CardContent></Card>
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Revisão cadastral</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-status-warn-text">{formatPecNumber.format(query.data.summary.byAction.registry_review)}</p>
            </CardContent></Card>
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Encaminhamento clínico</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-primary">{formatPecNumber.format(query.data.summary.byAction.clinical_referral)}</p>
            </CardContent></Card>
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Orientação (exame/vacina)</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{formatPecNumber.format(query.data.summary.byAction.guidance)}</p>
            </CardContent></Card>
            <Card className="shadow-none"><CardContent className="p-3">
              <p className="text-xs font-semibold text-muted-foreground">Divergência de área</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-status-warn-text">{formatPecNumber.format(query.data.summary.withAreaDivergence)}</p>
            </CardContent></Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Competência {formatCompetence(query.data.scope.month)} · Exibindo {query.data.rows.length} de {formatPecNumber.format(query.data.total)} cidadão(s) no recorte filtrado
            </span>
            {canExport && query.data.rows.length > 0 && (
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" className={touchTarget} aria-describedby={exportScopeId} onClick={() => exportCsv(query.data)}>
                  <Download className="size-4" aria-hidden="true" /> Exportar página (CSV)
                </Button>
                <span id={exportScopeId} className="sr-only">Exporta os registros exibidos nesta página.</span>
              </div>
            )}
          </div>

          {query.data.rows.length === 0 ? (
            <Card className="shadow-none"><CardContent className="p-6 text-sm text-muted-foreground">
              Nenhum cidadão pendente encontrado neste filtro de busca ativa.
            </CardContent></Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {query.data.rows.map((row, index) => (
                <Card key={`${row.name}-${row.birthDate ?? ""}-${index}`} className="shadow-none">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{row.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Nasc.: {formatDateBr(row.birthDate)}
                          {row.motherName ? ` · Mãe: ${row.motherName}` : ""}
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${actionTone(row.primaryAction)}`}>
                        <ActionIcon kind={row.primaryAction} />
                        <span>{row.primaryActionLabel}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-xs">
                      <Badge variant="outline">Cadastro: {formatArea(row.registryMicroArea)}</Badge>
                      {row.lastVisitMicroArea && (
                        <Badge variant={row.areaDivergence ? "warn" : "outline"}>
                          Última visita: {formatArea(row.lastVisitMicroArea)}
                        </Badge>
                      )}
                      {row.areaDivergence && (
                        <Badge variant="warn">Divergência de microárea</Badge>
                      )}
                    </div>

                    <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5 text-xs">
                      <p className="font-semibold text-muted-foreground">Motivos consolidados</p>
                      <ul className="space-y-1">
                        {row.reasons.map((reason, idx) => (
                          <li key={`${reason.code}-${idx}`} className="flex flex-wrap items-start gap-1.5">
                            <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium ${actionTone(reason.actionKind)}`}>
                              {reason.code}
                            </span>
                            <span className="text-foreground">
                              <strong>{reason.label}:</strong> {reason.detail}
                              <span className="ml-1 text-muted-foreground">({ACTIVE_SEARCH_ACTION_LABELS[reason.actionKind]})</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="grid grid-cols-1 gap-1 border-t pt-2.5 text-xs text-muted-foreground sm:grid-cols-2">
                      <div>
                        <span className="font-semibold text-foreground">Profissional da última visita:</span>{" "}
                        {row.lastVisitProfessional ?? "Sem registro nos últimos 12m"}
                        {row.lastVisitDate ? ` (${formatDateBr(row.lastVisitDate)}${row.lastVisitOutcome ? ` · ${row.lastVisitOutcome}` : ""})` : ""}
                      </div>
                      <div>
                        <span className="font-semibold text-foreground">Responsável territorial:</span>{" "}
                        Não atribuído isoladamente na fonte
                      </div>
                    </div>

                    {row.taskToken && query.data.stateAvailable && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          {row.taskStatus === "completed" ? (
                            <><CheckCircle2 className="size-3.5 text-status-ok-text" aria-hidden="true" /> Busca ativa concluída localmente</>
                          ) : row.taskStatus === "open" ? (
                            <><Clock3 className="size-3.5 text-status-warn-text" aria-hidden="true" /> Tarefa ACS aberta localmente</>
                          ) : (
                            "Nenhuma tarefa criada para este recorte"
                          )}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {row.taskStatus === "uncreated" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className={touchTarget}
                              disabled={taskMutation.isPending}
                              onClick={() => taskMutation.mutate({ token: row.taskToken!, status: "open" })}
                            >
                              <ClipboardPlus className="size-4" aria-hidden="true" /> Criar tarefa ACS
                            </Button>
                          )}
                          {row.taskStatus === "open" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="default"
                              className={touchTarget}
                              disabled={taskMutation.isPending}
                              onClick={() => taskMutation.mutate({ token: row.taskToken!, status: "completed" })}
                            >
                              <ClipboardCheck className="size-4" aria-hidden="true" /> Concluir
                            </Button>
                          )}
                          {row.taskStatus === "completed" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className={touchTarget}
                              disabled={taskMutation.isPending}
                              onClick={() => taskMutation.mutate({ token: row.taskToken!, status: "open" })}
                            >
                              Reabrir
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="tabular-nums">Página {query.data.page}</span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" className={touchTarget} disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                Anterior
              </Button>
              <Button type="button" size="sm" variant="outline" className={touchTarget} disabled={!query.data.hasNextPage} onClick={() => setPage(p => p + 1)}>
                Próxima
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PecAcsActiveSearchPage() {
  const directory = useQuery({
    queryKey: ["acs", "directory"],
    queryFn: ({ signal }) => pecJson<Directory>("acs/directory", undefined, signal),
    retry: false,
    staleTime: 60_000,
  });

  return (
    <div className="min-h-screen bg-background">
      <ModuleHeader title="Busca Ativa Unificada ACS" icon={Users} breadcrumb={{ to: "/acs", label: "Gestão ACS" }} />
      <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-5 sm:px-6 md:py-6 lg:px-8">
        {directory.isPending && <SectionSkeleton />}
        {directory.error && <ErrorBlock title="Não foi possível carregar unidades e equipes do PEC" error={directory.error} onRetry={() => void directory.refetch()} />}
        {directory.data && <AcsActiveSearchWorkspace directory={directory.data} />}
      </div>
    </div>
  );
}
