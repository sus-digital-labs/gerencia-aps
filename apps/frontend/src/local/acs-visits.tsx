import { Fragment, useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, ChevronUp, Download, FileText, FilterX, HelpCircle, Info, Search, TriangleAlert, UserRound } from "lucide-react";
import { csvCell } from "@shared/local-csv";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/access";
import { TableSkeleton } from "@/components/loading/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { loadAcsDirectory, loadAcsTimeline } from "../../../backend/local/acs-visits";
import { pecJson } from "./pec";
import { CompetenceSelect, ErrorBlock, formatCompetence, MoreFilters, pinnedCell, ScrollHint, StatusPill, touchTarget, type Tone } from "./modules-ui";

type Visits = Awaited<ReturnType<typeof loadAcsTimeline>>;
type Directory = Awaited<ReturnType<typeof loadAcsDirectory>> & { userCnes?: string | null; defaultCnes?: string | null; restricted?: boolean };
const day = (value: string) => value.split("-").reverse().join("/");
const missing = (value: string | number | null | undefined) => value === null || value === undefined || value === "" ? "Não informado" : String(value);
const outcomeLabels: Record<string, string> = { "1": "Realizada", "2": "Recusada", "3": "Ausente" };
function exportVisitsCsv(rows: Visits["rows"], periodStart: string) {
  const headers = ["Data", "Turno", "Cidadão", "Nascimento", "ACS responsável", "CBO", "Unidade", "INE", "Microárea", "Tipo de imóvel", "Desfecho", "Motivos"];
  const lines = [
    headers.map(csvCell).join(";"),
    ...rows.map(row => [
      day(row.day),
      missing(row.shift),
      row.citizen ?? "Sem identificação nominal",
      row.birth ? day(row.birth) : "Não informado",
      missing(row.name),
      row.cbo,
      missing(row.unit),
      row.ine,
      row.area === "unknown" ? "Não informada" : row.area,
      row.propertyType ?? "Não informado",
      outcomeLabels[row.outcome] ?? "Não informado",
      row.reasons.join(", "),
    ].map(csvCell).join(";")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `visitas-acs-${periodStart.slice(0, 7)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
const labels: Record<string, string> = {
  st_visita_compartilhada: "Visita compartilhada", nu_peso: "Peso (kg)", nu_altura: "Altura (cm)",
  nu_medicao_pressao_arterial: "Pressão arterial (mmHg)", nu_medicao_temperatura: "Temperatura (°C)",
  nu_medicao_glicemia: "Glicemia (mg/dL)", nu_prontuario: "Prontuário",
  st_mot_vis_cad_att: "Cadastro ou atualização", st_mot_vis_visita_periodica: "Visita periódica",
  st_mot_vis_busca_ativa: "Busca ativa", st_mot_vis_acompanhamento: "Acompanhamento",
  st_mot_vis_egresso_internacao: "Egresso de internação", st_mot_vis_ctrl_ambnte_vetor: "Controle ambiental ou vetorial",
  st_mot_vis_convte_atvidd_cltva: "Convite para atividade coletiva", st_mot_vis_orintacao_prevncao: "Orientação ou prevenção",
  st_mot_vis_outros: "Outros motivos", st_busca_ativa_consulta: "Busca ativa de consulta",
  st_busca_ativa_exame: "Busca ativa de exame", st_busca_ativa_vacina: "Busca ativa de vacina",
  st_busca_ativa_bolsa_familia: "Busca ativa de Bolsa Família",
  st_acomp_gestante: "Gestante", st_acomp_puerpera: "Puérpera", st_acomp_recem_nascido: "Recém-nascido",
  st_acomp_crianca: "Criança", st_acomp_pessoa_desnutricao: "Desnutrição",
  st_acomp_pessoa_reabil_deficie: "Reabilitação ou deficiência", st_acomp_pessoa_hipertensao: "Hipertensão",
  st_acomp_pessoa_diabetes: "Diabetes", st_acomp_pessoa_asma: "Asma", st_acomp_pessoa_dpoc_enfisema: "DPOC ou enfisema",
  st_acomp_pessoa_cancer: "Câncer", st_acomp_pessoa_doenca_cronica: "Outra doença crônica",
  st_acomp_pessoa_hanseniase: "Hanseníase", st_acomp_pessoa_tuberculose: "Tuberculose",
  st_acomp_sintomaticos_respirat: "Sintomas respiratórios", st_acomp_tabagista: "Tabagismo",
  st_acomp_domiciliados_acamados: "Domiciliado ou acamado", st_acomp_condi_vulnerab_social: "Vulnerabilidade social",
  st_acomp_condi_bolsa_familia: "Bolsa Família", st_acomp_saude_mental: "Saúde mental",
  st_acomp_usuario_alcool: "Uso de álcool", st_acomp_usuario_outras_drogra: "Uso de outras drogas",
  st_acomp_pessoa_idosa: "Pessoa idosa", st_ctrl_amb_vet_acao_educativa: "Ação educativa",
  st_ctrl_amb_vet_imovel_foco: "Imóvel com foco", st_ctrl_amb_vet_acao_mecanica: "Ação mecânica",
  st_ctrl_amb_vet_tratamnt_focal: "Tratamento focal", st_nao_possui_cpf: "Não possui CPF",
};
// Mesmo mapeamento das outras telas de ACS: realizada ok, ausente atenção, recusada pendente, sem informação neutra.
const outcomeTones: Record<string, { label: string; tone: Tone }> = {
  "1": { label: "Realizada", tone: "ok" },
  "3": { label: "Ausente", tone: "warn" },
  "2": { label: "Recusada", tone: "danger" },
};
function OutcomePill({ outcome }: { outcome: string }) {
  const known = outcomeTones[outcome];
  return known
    ? <StatusPill tone={known.tone} className="whitespace-nowrap">{known.label}</StatusPill>
    : <StatusPill tone="neutral" icon={HelpCircle} className="whitespace-nowrap">Não informado</StatusPill>;
}
/** Microárea digitada: dois dígitos, FA ou o valor técnico "unknown" (Não identificada), sem quebrar a caixa. */
function normalizeArea(value: string) {
  const trimmed = value.trim();
  if (/^fa$/i.test(trimmed)) return "FA";
  if (/^unknown$/i.test(trimmed) || /^n[ãa]o identificada$/i.test(trimmed)) return "unknown";
  return trimmed;
}
type DetailValue = string | number | null | undefined;
const filled = (value: DetailValue) => value !== null && value !== undefined && value !== "";
export function VisitRows({ data, today, onPage }: { data: Visits; today: string; onPage: (page: number) => void }) {
  const { user } = useAuth();
  const canExport = hasPermission(user, "feature:reports-export");
  const csvScopeId = useId();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // O contêiner define a largura visível usada para prender o detalhe aberto dentro da tela.
  return <section className="@container rounded-xl border bg-card p-4 text-card-foreground md:p-5">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><FileText className="size-5 text-primary" aria-hidden="true" />Cidadãos Visitados</h2>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border bg-muted px-3 py-1 text-sm tabular-nums text-muted-foreground">{data.rows.length} visitas nesta página</span>
        {canExport && data.rows.length > 0 && (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button type="button" size="sm" variant="outline" className={touchTarget} aria-describedby={csvScopeId}
              onClick={() => exportVisitsCsv(data.rows, data.period.periodStart)}>
              <Download className="size-4" aria-hidden="true" /> Exportar CSV
            </Button>
            <span id={csvScopeId} className="text-xs text-muted-foreground">Exporta apenas as visitas desta página.</span>
          </div>
        )}
      </div>
    </header>
    {/* Cidadão (com Expandir) fica preso à esquerda no celular; desfecho e dias vêm logo depois. */}
    <div className="mb-2"><ScrollHint /></div>
    <Table aria-label="Cidadãos visitados" className="min-w-[720px] md:min-w-0">
      <TableHeader><TableRow className="hover:bg-transparent">
        {["Cidadão", "Desfecho", "Dias", "Alerta", "Data / turno", "ACS responsável", "Tipo"].map((label, index) =>
          <TableHead key={label} className={`text-xs uppercase tracking-wide ${index === 0 ? pinnedCell : ""}`}>{label}</TableHead>)}
      </TableRow></TableHeader>
      <TableBody>{data.rows.map(row => {
        const open = expanded.has(row.id);
        const days = Math.max(0, Math.floor((Date.parse(today) - Date.parse(row.day)) / 86_400_000));
        const alerts = [!row.citizen && "Cidadão sem identificação nominal", !row.cpf && !row.cns && "CPF e CNS não informados",
          row.outcome !== "1" && "Visita sem realização confirmada"].filter(Boolean) as string[];
        const fields = Object.entries({
          "Responsável cadastrado": row.responsible, "CPF do responsável": row.responsibleCpf,
          "CNS do responsável": row.responsibleCns, "Nascimento do cidadão": row.birth ? day(row.birth) : null,
          "Equipe": row.team, CNES: row.cnes, INE: row.ine, CBO: row.cbo,
          "Tipo de imóvel": row.propertyType, "Contexto da glicemia": row.glucoseType, "Turno": row.shift, "Horário exato": "Indisponível nesta fonte",
          "Motivos registrados": row.reasons.join(", ") || null,
          ...Object.fromEntries(Object.entries(labels).map(([key, label]) => [
            label, key.startsWith("st_") ? row.details[key] === 1 ? "Sim" : row.details[key] === 0 ? "Não" : null : row.details[key],
          ])),
        } as Record<string, DetailValue>);
        const recorded = fields.filter(([, value]) => filled(value));
        const empty = fields.filter(([, value]) => !filled(value));
        return <Fragment key={row.id}>
          <TableRow>
            <TableCell className={`${pinnedCell} min-w-[10rem] max-w-[13rem] whitespace-normal md:max-w-none`}><div className="flex gap-2"><UserRound className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><div className="min-w-0">
              <p className="break-words">{row.citizen ?? "Sem identificação nominal"}</p>
              <p className="text-xs tabular-nums text-muted-foreground">CPF · {missing(row.cpf)}</p>
              <p className="text-xs tabular-nums text-muted-foreground">CNS · {missing(row.cns)}</p>
              <Button variant="ghost" size="sm" className={`-ml-3 mt-1 ${touchTarget}`}
                aria-expanded={open} aria-controls={`visit-${row.id}`} onClick={() => toggle(row.id)}>
                {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{open ? "Recolher" : "Expandir"}
              </Button>
            </div></div></TableCell>
            <TableCell><OutcomePill outcome={row.outcome} /></TableCell>
            <TableCell><span className="whitespace-nowrap rounded-full border bg-muted px-2.5 py-0.5 text-xs tabular-nums">{days} dias</span></TableCell>
            <TableCell>{alerts.length
              ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-status-warn-text">
                <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{alerts.length} {alerts.length > 1 ? "alertas" : "alerta"}
                <span className="sr-only">: {alerts.join("; ")}</span>
              </span>
              : <><span aria-hidden="true">—</span><span className="sr-only">Sem pendência identificada</span></>}</TableCell>
            <TableCell><div className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><div>
              <time dateTime={row.day} className="tabular-nums">{day(row.day)}</time><p className="text-xs text-muted-foreground">{missing(row.shift)}</p>
            </div></div></TableCell>
            <TableCell><p>{missing(row.name)}</p><p className="text-xs text-muted-foreground">Unidade · {missing(row.unit)}</p>
              <p className="text-xs text-muted-foreground">MA · {row.area === "unknown" ? "Não informada" : row.area}</p></TableCell>
            <TableCell className="max-w-40 whitespace-normal text-xs">{row.propertyType ?? "Não informado"}</TableCell>
          </TableRow>
          {open && <TableRow id={`visit-${row.id}`} className="bg-muted/40 hover:bg-muted/40">
            <TableCell colSpan={7} className="whitespace-normal p-4">
              <div className="sticky left-4 max-w-[calc(100cqw-2rem)] space-y-4">
                {alerts.length > 0 && <p className="flex items-start gap-2 text-sm text-status-warn-text">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span><span className="font-semibold">Atenção:</span> {alerts.join(" · ")}</span>
                </p>}
                <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {recorded.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words">{missing(value)}</dd></div>)}
                </dl>
                {empty.length > 0 && <details className="rounded-lg border bg-card p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Campos sem registro ({empty.length})</summary>
                  <ul className="mt-2 grid gap-x-8 gap-y-1 text-muted-foreground sm:grid-cols-2 lg:grid-cols-3">
                    {empty.map(([label]) => <li key={label}>{label}</li>)}
                  </ul>
                </details>}
              </div>
            </TableCell>
          </TableRow>}
        </Fragment>;
      })}</TableBody>
    </Table>
    {!data.rows.length && <p role="status" className="py-8 text-center text-muted-foreground">Nenhuma visita encontrada com estes filtros.</p>}
    <nav aria-label="Paginação" className="mt-4 flex items-center justify-end gap-3">
      <Button variant="outline" size="sm" className={touchTarget} disabled={data.page === 1} onClick={() => onPage(data.page - 1)}>Anterior</Button>
      <span className="text-sm tabular-nums">Página {data.page}</span>
      <Button variant="outline" size="sm" className={touchTarget} disabled={!data.hasNextPage} onClick={() => onPage(data.page + 1)}>Próxima</Button>
    </nav>
  </section>;
}

export function VisitsWorkspace({ directory, initial, mode = "visits" }: { directory: Directory; initial: URLSearchParams; mode?: "visits" | "history" }) {
  const defaultCnes = directory.userCnes ?? directory.defaultCnes ?? initial.get("cnes") ?? "";
  const defaultMonth = directory.restricted ? directory.today.slice(0, 7) : initial.get("competencia") ?? directory.today.slice(0, 7);
  const autoDate = mode === "visits" && (directory.restricted || !initial.get("competencia")) ? directory.today : "";
  const [cnes, setCnes] = useState(defaultCnes);
  const [ine, setIne] = useState(directory.userCnes ? "" : initial.get("ine") ?? "");
  const [month, setMonth] = useState(defaultMonth);
  const [date, setDate] = useState(autoDate);
  const [outcome, setOutcome] = useState("");
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [cbo, setCbo] = useState("");
  const [submitted, setSubmitted] = useState<URLSearchParams | null>(() => mode === "visits" && directory.defaultCnes ? new URLSearchParams({
    cnes: directory.defaultCnes, month: directory.today.slice(0, 7), day: directory.today, page: "1",
  }) : null);
  const query = useQuery({
    queryKey: ["pec-acs", "timeline", submitted?.toString()], enabled: submitted !== null,
    queryFn: ({ signal }) => pecJson<Visits>("acs/timeline", submitted!, signal),
    retry: false, refetchOnWindowFocus: false, gcTime: 0, staleTime: 0, placeholderData: keepPreviousData,
  });
  const units = [...new Map(directory.teams.map(team => [team.cnes, team.unitName]))];
  const field = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60";
  const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium";
  const activeSecondary = [outcome, search.trim(), area.trim(), cbo].filter(Boolean).length;
  return <div className="space-y-4">
    <form className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2 lg:grid-cols-3"
      onSubmit={event => {
        event.preventDefault();
        const params = new URLSearchParams({ month, page: "1" });
        if (cnes) params.set("cnes", cnes);
        if (ine) params.set("ine", ine);
        if (date) params.set("day", date);
        if (outcome) params.set("outcome", outcome);
        if (search.trim()) params.set("search", search.trim());
        if (area.trim()) params.set("area", normalizeArea(area));
        if (cbo) params.set("cbo", cbo);
        setSubmitted(params);
        if (submitted?.toString() === params.toString()) void query.refetch();
      }}>
      <label className={label}>Unidade<select className={field} value={cnes} disabled={Boolean(directory.userCnes)} onChange={event => { setCnes(event.target.value); setIne(""); }}>
        {!directory.restricted && <option value="">Todas as unidades</option>}{units.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select></label>
      <label className={label}>Equipe<select className={field} value={ine} disabled={!cnes} onChange={event => setIne(event.target.value)}>
        <option value="">Todas as equipes</option>{directory.teams.filter(team => team.cnes === cnes).map(team => <option key={team.ine} value={team.ine}>{team.name}</option>)}
      </select></label>
      <CompetenceSelect value={month} min={directory.minMonth} max={directory.maxMonth}
        onChange={value => { setMonth(value); setDate(""); }} />
      <label className={label}>Data da visita<Input type="date" value={date} min={`${month}-01`} max={month === directory.maxMonth ? directory.today : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)}
        onChange={event => setDate(event.target.value)} /></label>
      <MoreFilters active={activeSecondary}>
        <label className={label}>Desfecho<select className={field} value={outcome} onChange={event => setOutcome(event.target.value)}>
          <option value="">Todos</option><option value="1">Realizada</option><option value="2">Recusada</option><option value="3">Ausente</option><option value="unknown">Não informado</option>
        </select></label>
        <label className={label}>Cidadão, CPF ou CNS<Input value={search} maxLength={100} placeholder="Nome ou documento" onChange={event => setSearch(event.target.value)} /></label>
        <label className={label}>Microárea<Input value={area} pattern="([0-9]{2}|[Ff][Aa]|unknown)" maxLength={7} placeholder="Todas" aria-describedby="visits-area-hint" onChange={event => setArea(event.target.value)} />
          <span id="visits-area-hint" className="text-xs font-normal text-muted-foreground">Dois dígitos, ex. 01. FA para fora de área.</span></label>
        <label className={label}>Ocupação<select className={field} value={cbo} onChange={event => setCbo(event.target.value)}>
          <option value="">ACS e TACS</option><option value="515105">ACS</option><option value="322255">TACS</option>
        </select></label>
      </MoreFilters>
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" className={`flex-1 ${touchTarget}`} disabled={query.isFetching}><Search className="size-4" aria-hidden="true" />{query.isFetching ? "Buscando…" : "Buscar"}</Button>
        <Button type="button" variant="outline" className={touchTarget} onClick={() => {
          setCnes(directory.userCnes ?? "");
          setIne("");
          setMonth(directory.restricted ? directory.today.slice(0, 7) : directory.defaultMonth);
          setDate("");
          setOutcome("");
          setSearch("");
          setArea("");
          setCbo("");
          setSubmitted(null);
        }}>
          <FilterX className="size-4" aria-hidden="true" /> Limpar filtros
        </Button>
      </div>
    </form>
    {/* Sem busca automática para quem vê várias unidades: a lista é nominal e cada consulta fica na trilha de auditoria. */}
    {!submitted && <p role="status" className="flex items-start gap-2 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Defina os filtros e clique em Buscar para consultar as visitas. A lista mostra dados nominais e cada consulta fica registrada na trilha de auditoria.</span>
    </p>}
    {submitted && <p className="text-sm text-muted-foreground">Última busca · {submitted.get("day") ? day(submitted.get("day")!) : formatCompetence(submitted.get("month"))} · {submitted.get("cnes") ? units.find(([code]) => code === submitted.get("cnes"))?.[1] ?? submitted.get("cnes") : "Todas as unidades"}</p>}
    {query.isError && <ErrorBlock title="Não foi possível consultar as visitas dos ACS" error={query.error} retrying={query.isFetching}
      onRetry={() => void query.refetch()} updatedAt={query.dataUpdatedAt}
      scope={submitted ? [submitted.get("cnes") ? units.find(([code]) => code === submitted.get("cnes"))?.[1] ?? submitted.get("cnes") : "Todas as unidades",
        submitted.get("day") ? day(submitted.get("day")!) : `competência ${formatCompetence(submitted.get("month"))}`].join(" · ") : undefined} />}
    {submitted && query.isFetching && query.data && <p role="status" className="text-sm text-muted-foreground">Consultando visitas…</p>}
    {submitted && query.isFetching && !query.data && <TableSkeleton rows={6} columns={8} label="Consultando visitas…" />}
    {/* A tabela anterior continua na tela durante a nova consulta, sem desmontar a página a cada clique. */}
    {query.data && !query.isError && <div aria-busy={query.isFetching} className={query.isFetching ? "opacity-60 transition-opacity motion-reduce:transition-none" : undefined}>
      <VisitRows data={query.data} today={directory.today} onPage={page => {
        // Enquanto a nova busca carrega, a tabela antiga não pagina: a página dela não vale para a busca nova.
        if (query.isFetching) return;
        const next = new URLSearchParams(submitted!); next.set("page", String(page)); setSubmitted(next);
      }} />
    </div>}
  </div>;
}
