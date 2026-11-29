import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Calculator, Download, Search, Shield } from "lucide-react";
import { csvCell } from "@shared/local-csv";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { loadQuality, loadQualityList, QualityListKind, QualityListRequest } from "../../../backend/local/modules-quality";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { formatPecNumber, pecJson, usePecScope } from "./pec";
import {
  areaLabel, ModuleFrame, ModuleNotice, ModulePanel, ModuleQueryState, ModuleScopeFilters, ModuleStats,
  shortDate, touchTarget, useScopedModule,
} from "./modules-ui";

type Quality = Awaited<ReturnType<typeof loadQuality>>;
type QualityList = Awaited<ReturnType<typeof loadQualityList>>;
type Kind = QualityListKind;

const kinds: Record<Kind, { title: string; empty: string }> = {
  search: { title: "Busca ativa", empty: "Nenhum cadastro corresponde ao termo nesta equipe." },
  "no-team": { title: "Sem equipe", empty: "Nenhum cidadão ativo sem vínculo de equipe encontrado no PEC." },
  "invalid-team": { title: "Equipe inválida", empty: "Nenhum cadastro ativo vinculado a equipe inativa ou inexistente nesta unidade." },
  "last-attendance": { title: "Sem atendimento", empty: "Todos os cidadãos vinculados tiveram atendimento dentro da janela informada." },
  "post-death": { title: "Pós-óbito", empty: "Nenhum atendimento ou visita com data posterior à data de óbito." },
  "area-divergence": { title: "Divergência de área", empty: "Nenhuma divergência entre microárea cadastral e última visita nos últimos 12m." },
  "age-calculator": { title: "Calculadora", empty: "Nenhum cidadão encontrado para essa faixa etária e sexo." },
  duplicates: { title: "Duplicados", empty: "Nenhum CPF ou CNS repetido entre os cadastros ativos da equipe." },
  "missing-cpf": { title: "Sem CPF", empty: "Nenhum cadastro ativo sem CPF preenchido nesta equipe." },
  deaths: { title: "Óbitos", empty: "Nenhum óbito sinalizado no cadastro desta equipe." },
};

const formatSex = (sex: "M" | "F" | null) => sex === "M" ? "Masculino" : sex === "F" ? "Feminino" : "—";

function QualityRows({
  team, kind, page, setPage, term, area, sex, minAge, maxAge, daysWithoutAttendance, canExport,
}: {
  team: PecTeam;
  kind: Kind;
  page: number;
  setPage: (page: number) => void;
  term?: string;
  area?: string;
  sex?: "all" | "M" | "F";
  minAge?: string;
  maxAge?: string;
  daysWithoutAttendance?: string;
  canExport: boolean;
}) {
  const [data, setData] = useState<QualityList>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const { cnes, ine } = team;

  function buildParams(targetPage: number, size = 50) {
    const params = new URLSearchParams({ cnes, ine, kind, page: String(targetPage), pageSize: String(size) });
    if (term) params.set("term", term);
    if (area) params.set("area", area);
    if (sex && sex !== "all") params.set("sex", sex);
    if (minAge && /^\d+$/.test(minAge)) params.set("minAge", minAge);
    if (maxAge && /^\d+$/.test(maxAge)) params.set("maxAge", maxAge);
    if (kind === "last-attendance" && daysWithoutAttendance && /^\d+$/.test(daysWithoutAttendance)) {
      params.set("daysWithoutAttendance", daysWithoutAttendance);
    }
    return params;
  }

  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError(undefined);
    pecJson<QualityList>("quality-list", buildParams(page, 50), controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [attempt, cnes, ine, kind, page, term, area, sex, minAge, maxAge, daysWithoutAttendance]);

  async function exportCalculatorCsv() {
    if (!canExport || exporting) return;
    setExporting(true);
    try {
      const collected: QualityList["rows"] = [];
      let batchPage = 1;
      let hasNext = true;
      while (hasNext && batchPage <= 10) {
        const res = await pecJson<QualityList>("quality-list", buildParams(batchPage, 500));
        collected.push(...res.rows);
        hasNext = res.hasNextPage;
        batchPage += 1;
      }
      if (!collected.length) return;
      const headers = ["Nome cadastrado", "Sexo", "Idade", "Nascimento", "Microárea", "CPF informado", "CNS informado"];
      const lines = [
        headers.map(csvCell).join(";"),
        ...collected.map(row => [
          row.name ?? "Nome ausente",
          formatSex(row.sex),
          row.age ?? "",
          shortDate(row.birthDate),
          areaLabel(row.area?.toUpperCase() === "FA" ? "fora" : row.area ?? "sem"),
          row.hasCpf ? "Sim" : "Não",
          row.hasCns ? "Sim" : "Não",
        ].map(csvCell).join(";")),
      ];
      const blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `qualidade-${kind}-${team.ine}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  if (error) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive-text">
      {error}
      <Button variant="outline" size="sm" onClick={() => setAttempt(attempt + 1)}>Tentar novamente</Button>
    </div>
  );
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Consultando cadastros no PEC local…</p>;

  const documents = kind === "search" || kind === "missing-cpf" || kind === "no-team" || kind === "invalid-team" || kind === "age-calculator";
  const showAgeSex = kind === "age-calculator" || kind === "no-team" || kind === "invalid-team" || kind === "last-attendance";

  return (
    <div className="space-y-3">
      {kind === "age-calculator" && canExport && data.rows.length > 0 && (
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" className={touchTarget} disabled={exporting} onClick={() => void exportCalculatorCsv()}>
            <Download className="size-4" aria-hidden="true" />
            {exporting ? "Exportando…" : "Exportar CSV da faixa"}
          </Button>
        </div>
      )}
      {data.rows.length ? (
        <Table>
          <TableCaption>{kinds[kind].title} no cadastro do PEC</TableCaption>
          <TableHeader><TableRow>
            {kind === "duplicates" && <TableHead>Grupo de revisão</TableHead>}
            <TableHead>Nome cadastrado</TableHead>
            <TableHead>Microárea</TableHead>
            {kind === "area-divergence" && <TableHead>Última visita (MA)</TableHead>}
            {kind === "invalid-team" && <TableHead>INE vinculado</TableHead>}
            {showAgeSex && <TableHead>Idade / Sexo</TableHead>}
            {documents && <TableHead>Documentos informados</TableHead>}
            {kind === "search" && <TableHead>Situação</TableHead>}
            {(kind === "deaths" || kind === "post-death") && <TableHead>Data de óbito</TableHead>}
            {kind === "post-death" && <TableHead>Evento posterior ao óbito</TableHead>}
            {kind === "last-attendance" && <TableHead>Último atendimento</TableHead>}
          </TableRow></TableHeader>
          <TableBody>{data.rows.map((row, index) => (
            <TableRow key={index}>
              {kind === "duplicates" && <TableCell>Grupo {row.duplicateGroup} · {row.documentKind} · {row.groupSize} cadastros</TableCell>}
              <TableCell className="font-medium">{row.name ?? "Nome ausente"}</TableCell>
              <TableCell>{areaLabel(row.area?.toUpperCase() === "FA" ? "fora" : row.area ?? "sem")}</TableCell>
              {kind === "area-divergence" && (
                <TableCell>
                  <Badge variant="warn">{areaLabel(row.lastVisitArea?.toUpperCase() === "FA" ? "fora" : row.lastVisitArea ?? "sem")}</Badge>
                </TableCell>
              )}
              {kind === "invalid-team" && <TableCell className="tabular-nums">{row.teamIne ?? "—"}</TableCell>}
              {showAgeSex && (
                <TableCell className="whitespace-nowrap tabular-nums">
                  {row.age !== null ? `${row.age} anos` : "Sem DN"} · {formatSex(row.sex)}
                </TableCell>
              )}
              {documents && <TableCell>{[row.hasCpf && "CPF", row.hasCns && "CNS"].filter(Boolean).join(" e ") || "Sem CPF e CNS"}</TableCell>}
              {kind === "search" && <TableCell>{row.deceased ? "Óbito sinalizado" : "Ativo"}</TableCell>}
              {(kind === "deaths" || kind === "post-death") && <TableCell>{shortDate(row.deathDate)}</TableCell>}
              {kind === "post-death" && (
                <TableCell className="whitespace-nowrap">
                  <Badge variant="danger">{shortDate(row.lastEventDate ?? null)} · {row.eventType}</Badge>
                </TableCell>
              )}
              {kind === "last-attendance" && (
                <TableCell className="whitespace-nowrap tabular-nums">
                  {row.lastAttendanceDate
                    ? `${shortDate(row.lastAttendanceDate ?? null)} (${row.daysSinceAttendance}d)`
                    : "Sem atendimento registrado"}
                </TableCell>
              )}
            </TableRow>
          ))}</TableBody>
        </Table>
      ) : <p role="status" className="text-sm text-muted-foreground">{kinds[kind].empty}</p>}
      {(page > 1 || data.hasNextPage) && (
        <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <Button variant="outline" size="sm" className={touchTarget} onClick={() => setPage(page - 1)} disabled={page === 1}>Anterior</Button>
          <span className="tabular-nums">Página {page}</span>
          <Button variant="outline" size="sm" className={touchTarget} onClick={() => setPage(page + 1)} disabled={!data.hasNextPage}>Próxima</Button>
        </div>
      )}
    </div>
  );
}

function QualityListPanel({ team, kind, canExport }: { team: PecTeam; kind: Kind; canExport: boolean }) {
  const [page, setPage] = useState(1);
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [areaInput, setAreaInput] = useState("");
  const [area, setArea] = useState("");
  const [sex, setSex] = useState<"all" | "M" | "F">("all");
  const [minAge, setMinAge] = useState("0");
  const [maxAge, setMaxAge] = useState("120");
  const [daysWithoutAttendance, setDaysWithoutAttendance] = useState("365");

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === "search" && input.trim().length < 3) return;
    setPage(1);
    setTerm(input.trim());
    const cleanArea = areaInput.trim();
    setArea(/^fa$/i.test(cleanArea) ? "FA" : /^unknown$/i.test(cleanArea) ? "unknown" : cleanArea);
  }

  const showFilterForm = ["search", "no-team", "invalid-team", "last-attendance", "area-divergence", "age-calculator"].includes(kind);

  return (
    <ModulePanel title={kinds[kind].title}>
      {kind === "duplicates" && <ModuleNotice>CPF ou CNS com o mesmo preenchimento sinaliza revisão. A confirmação e a unificação cadastral são feitas no PEC do município.</ModuleNotice>}
      {kind === "missing-cpf" && <ModuleNotice>Confira o cadastro na unidade antes de corrigir um documento ausente. O PEC pode registrar justificativa para quem não possui CPF.</ModuleNotice>}
      {kind === "no-team" && <ModuleNotice>Lista cidadãos ativos exibíveis no PEC sem nenhum vínculo ativo de equipe no município.</ModuleNotice>}
      {kind === "invalid-team" && <ModuleNotice>Cidadãos vinculados ativamente nesta unidade a um código INE inativo ou ausente no cadastro de equipes.</ModuleNotice>}
      {kind === "post-death" && <ModuleNotice>Lista exclusivamente cidadãos com evento clínico ou visita cuja data real de realização é posterior à data de óbito registrada (não inclui lançamentos tardios de eventos anteriores ao óbito).</ModuleNotice>}
      {kind === "area-divergence" && <ModuleNotice>Compara a microárea cadastral atual com a microárea registrada na última visita domiciliar nos últimos 12 meses.</ModuleNotice>}
      {kind === "deaths" && <p className="text-sm text-muted-foreground">Considera a situação do cidadão ou a saída por óbito no vínculo da equipe.</p>}

      {showFilterForm && (
        <form onSubmit={applyFilters} className="flex flex-wrap items-end gap-3 rounded-xl bg-muted/60 p-3" autoComplete="off">
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
            {kind === "search" ? "Nome, CPF ou CNS (mín. 3 letras)" : "Filtrar por nome"}
            <Input
              type="search"
              value={input}
              onChange={event => setInput(event.target.value)}
              maxLength={120}
              placeholder={kind === "search" ? "Nome com 3 letras ou documento completo" : "Nome opcional…"}
              className="bg-card font-normal text-foreground max-sm:min-h-11"
            />
          </label>
          {kind !== "search" && (
            <label className="flex w-28 flex-col gap-1 text-xs font-semibold text-muted-foreground">
              Microárea
              <Input
                value={areaInput}
                onChange={event => setAreaInput(event.target.value)}
                placeholder="01 / FA"
                maxLength={7}
                className="bg-card font-normal text-foreground max-sm:min-h-11"
              />
            </label>
          )}
          {kind === "last-attendance" && (
            <label className="flex w-40 flex-col gap-1 text-xs font-semibold text-muted-foreground">
              Dias sem atendimento
              <Input
                type="number"
                min={1}
                max={3650}
                value={daysWithoutAttendance}
                onChange={event => { setDaysWithoutAttendance(event.target.value); setPage(1); }}
                className="bg-card font-normal text-foreground max-sm:min-h-11"
              />
            </label>
          )}
          {kind === "age-calculator" && (
            <>
              <label className="flex w-24 flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Idade mín.
                <Input type="number" min={0} max={130} value={minAge} onChange={e => { setMinAge(e.target.value); setPage(1); }} className="bg-card font-normal text-foreground max-sm:min-h-11" />
              </label>
              <label className="flex w-24 flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Idade máx.
                <Input type="number" min={0} max={130} value={maxAge} onChange={e => { setMaxAge(e.target.value); setPage(1); }} className="bg-card font-normal text-foreground max-sm:min-h-11" />
              </label>
              <label className="flex w-36 flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Sexo
                <select
                  value={sex}
                  onChange={e => { setSex(e.target.value as "all" | "M" | "F"); setPage(1); }}
                  className="h-9 rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground max-sm:min-h-11"
                >
                  <option value="all">Ambos</option>
                  <option value="F">Feminino</option>
                  <option value="M">Masculino</option>
                </select>
              </label>
            </>
          )}
          <Button type="submit" size="sm" className={touchTarget} disabled={kind === "search" && input.trim().length < 3}>
            {kind === "age-calculator" ? <Calculator className="size-4" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
            {kind === "age-calculator" ? "Calcular recorte" : "Pesquisar"}
          </Button>
        </form>
      )}

      {(kind !== "search" || term) && (
        <QualityRows
          key={`${kind}/${page}/${term}/${area}/${sex}/${minAge}/${maxAge}/${daysWithoutAttendance}`}
          {...{ team, kind, page, setPage, term, area, sex, minAge, maxAge, daysWithoutAttendance, canExport }}
        />
      )}
    </ModulePanel>
  );
}

function Population({ data }: { data: Quality }) {
  const highest = Math.max(1, ...data.ages.map(row => row.people));
  const total = Math.max(1, data.activePeople);
  return (
    <div className="space-y-4">
      <ModulePanel title="Completude cadastral (CI / CDT) e atualidade do PEC" description={`Cadastro vigente consultado em ${shortDate(data.asOf)}.`}>
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-muted/60 p-3">
            <p className="text-xs font-semibold text-muted-foreground">Com Cadastro Individual (CI)</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
              {formatPecNumber.format(data.ciCdtCompleteness.withCi)}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                ({Math.round((data.ciCdtCompleteness.withCi / total) * 100)}%)
              </span>
            </p>
          </div>
          <div className="rounded-lg bg-muted/60 p-3">
            <p className="text-xs font-semibold text-muted-foreground">CI em dia (≤ 24m)</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-status-ok-text">
              {formatPecNumber.format(data.ciCdtCompleteness.currentCi24m)}
            </p>
          </div>
          <div className="rounded-lg bg-muted/60 p-3">
            <p className="text-xs font-semibold text-muted-foreground">Com Ficha Domiciliar (CDT)</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
              {formatPecNumber.format(data.ciCdtCompleteness.withCdt)}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                ({Math.round((data.ciCdtCompleteness.withCdt / total) * 100)}%)
              </span>
            </p>
          </div>
          <div className="rounded-lg bg-muted/60 p-3">
            <p className="text-xs font-semibold text-muted-foreground">CDT em dia (≤ 24m)</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-status-ok-text">
              {formatPecNumber.format(data.ciCdtCompleteness.currentCdt24m)}
            </p>
          </div>
        </div>
        {data.freshness && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Frescor da réplica PEC:</span>
            <span>Fatos consolidados até <strong className="text-foreground tabular-nums">{shortDate(data.freshness.factsThrough)}</strong></span>
            <span>Atendimentos até <strong className="text-foreground tabular-nums">{shortDate(data.freshness.attendancesThrough?.slice(0, 10) ?? null)}</strong></span>
            <span>Fichas visita até <strong className="text-foreground tabular-nums">{shortDate(data.freshness.formsThrough?.slice(0, 10) ?? null)}</strong></span>
            {data.freshness.stale && (
              <span className="inline-flex items-center gap-1 font-medium text-status-warn-text">
                <AlertTriangle className="size-3.5" aria-hidden="true" /> Defasagem de {data.freshness.lagDays} dia(s)
              </span>
            )}
          </div>
        )}
      </ModulePanel>

      <ModulePanel title="População ativa por faixa etária">
        <ul className="space-y-3">
          {data.ages.map(row => (
            <li key={row.band} className="grid grid-cols-[minmax(8rem,1fr)_2fr_auto] items-center gap-3 text-sm">
              <span>{row.band}</span>
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-primary/15">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${row.people / highest * 100}%` }} />
              </span>
              <span className="min-w-8 text-right font-semibold tabular-nums">{formatPecNumber.format(row.people)}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          {formatPecNumber.format(data.missingCns)} cadastros sem CNS preenchido e {formatPecNumber.format(data.withoutDocument)} sem CPF e sem CNS.
        </p>
      </ModulePanel>
    </div>
  );
}

export function PecQualityPage() {
  const scope = usePecScope();
  const { user } = useAuth();
  const canExport = hasPermission(user, "feature:reports-export");
  const query = useScopedModule<Quality>("quality", scope, false);
  const data = query.data;
  return (
    <ModuleFrame title="Qualidade de Dados" description="Busca ativa, consistência cadastral e auditoria da base no PEC" icon={Shield} theme="quality">
      <ModuleScopeFilters scope={scope} current />
      <ModuleQueryState scope={scope} query={query} />
      {data && scope.team && (
        <>
          <ModuleStats items={[
            { label: "Cadastros ativos", value: data.activePeople, detail: `${data.withoutRecentAttendance365d} sem atendimento há 365d+` },
            { label: "Sem equipe / INE inválido", value: data.noTeam + data.invalidTeam, detail: `${data.noTeam} sem equipe · ${data.invalidTeam} INE inválido` },
            { label: "Duplicados / Sem CPF", value: data.duplicateCpfGroups + data.duplicateCnsGroups, detail: `${data.missingCpf} sem CPF · ${data.areaDivergence} divergência área` },
            { label: "Óbitos / Pós-óbito", value: data.markedDeceased, detail: `${data.postDeath} evento pós-óbito · ${data.missingDeathDate} sem data` },
          ]} />
          <Tabs defaultValue="search" key={`${scope.team.cnes}/${scope.team.ine}`}>
            <TabsList className="h-auto flex-wrap">
              {(["search", "population", "no-team", "invalid-team", "last-attendance", "post-death", "area-divergence", "age-calculator", "duplicates", "missing-cpf", "deaths"] as const).map(kind => (
                <TabsTrigger key={kind} value={kind} className="max-sm:min-h-11">
                  {kind === "population" ? "Completude & Faixas" : kinds[kind].title}
                </TabsTrigger>
              ))}
            </TabsList>
            {(Object.keys(kinds) as Kind[]).map(kind => (
              <TabsContent value={kind} key={kind}><QualityListPanel team={scope.team!} kind={kind} canExport={canExport} /></TabsContent>
            ))}
            <TabsContent value="population"><Population data={data} /></TabsContent>
          </Tabs>
        </>
      )}
    </ModuleFrame>
  );
}
