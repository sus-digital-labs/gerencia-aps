import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Building2, LayoutGrid, Search, Smile, Stethoscope, Users, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { APS_INDICATOR_GROUPS, INDICATOR_NAMES } from "@shared/aps-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCompetence } from "@/components/indicators/competence";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ScrollCue } from "@/components/indicators/ScrollCue";
import { ConceptChip, conceptBands, conceptStatus } from "@/components/indicators/StatusChip";
import { formatPecNumber, pecJson, usePecScope } from "@/local/pec";
import { useAuth } from "@/_core/hooks/useAuth";
import { canOpenScreen } from "@shared/rbac-access";
import { CardGridSkeleton } from "@/components/loading/skeletons";
import type { ReportData } from "../../../backend/local/reports-data";
import type { PecTeam } from "../../../backend/local/pec-directory";

/** Tipo de equipe pela sigla e pelo ícone; a cor fica reservada para identidade e situação. */
const types: Record<string, { label: string; icon: LucideIcon }> = {
  "70": { label: "eSF", icon: Users },
  "76": { label: "eAP", icon: Users },
  "71": { label: "eSB", icon: Smile },
  "72": { label: "eMulti", icon: Stethoscope },
};

export default function Teams() {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const { directory, teams, month } = usePecScope();
  const { user } = useAuth();
  const canIndividual = canOpenScreen(user, "/vinculo-acompanhamento/cadastro-individual");
  const canIndicators = canOpenScreen(user, "/");
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const visible = teams.filter(team => (type === "all" || team.typeCode === type) &&
    (!term || team.name.toLocaleLowerCase("pt-BR").includes(term) || team.ine.includes(term)));
  const counts: { label: string; value: number; icon: LucideIcon }[] = [
    { label: "Total de Equipes", value: teams.length, icon: Building2 },
    { label: "eSF", value: teams.filter(team => team.typeCode === "70").length, icon: Users },
    { label: "eSB", value: teams.filter(team => team.typeCode === "71").length, icon: Smile },
    { label: "eMulti", value: teams.filter(team => team.typeCode === "72").length, icon: Stethoscope },
  ];

  return (
    <div className="min-h-screen">
      <PageHeader icon={Users} title="Equipes de Saúde" subtitle="Equipes ativas no PEC"
        onRefresh={() => void directory.refetch()} refreshing={directory.isFetching}>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {counts.map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-xl border bg-card p-3">
                <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />{label}
                </dt>
                <dd className="mt-1 text-2xl font-bold leading-tight tabular-nums text-foreground">{directory.isSuccess ? value : "—"}</dd>
              </div>
            ))}
          </dl>
      </PageHeader>
      <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <Card className="shadow-none">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:min-w-64">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Buscar equipe" placeholder="Buscar por nome ou código INE..." value={search}
                onChange={event => setSearch(event.target.value)} className="pl-10" />
            </div>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger aria-label="Tipo de equipe" className="w-full sm:w-36"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todos</SelectItem>
                {Object.entries(types).map(([code, item]) => <SelectItem key={code} value={code}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
        {directory.isPending && <CardGridSkeleton count={6} label="Consultando equipes do PEC…" className="md:grid-cols-2 lg:grid-cols-3" />}
        {directory.isError && <PecErrorNotice error={directory.error} failedAt={directory.errorUpdatedAt} onRetry={() => void directory.refetch()} retrying={directory.isFetching} />}
        {directory.isSuccess && canIndicators && <TeamSituationMatrix teams={teams} month={month} linkTeam={canIndicators} />}
        {directory.isSuccess && !visible.length && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nenhuma equipe encontrada.</p>}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visible.map(team => {
            const appearance = types[team.typeCode ?? ""];
            const TypeIcon = appearance?.icon ?? Users;
            const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine, competencia: month });
            return (
              <Card key={`${team.cnes}/${team.ine}`} className="min-w-0 shadow-none">
                <CardContent className="space-y-4 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-accent p-2.5 text-primary" aria-hidden="true"><TypeIcon className="size-5" /></div>
                    <div className="min-w-0"><h2 className="font-semibold text-foreground [overflow-wrap:anywhere]">{team.name}</h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {appearance && <Badge className="border-transparent bg-secondary text-secondary-foreground shadow-none hover:bg-secondary">{appearance.label}</Badge>}
                        <span className="text-xs tabular-nums text-muted-foreground">INE {team.ine}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-muted p-2 text-sm text-foreground">
                    <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="min-w-0">{team.unitName} · CNES <span className="tabular-nums">{team.cnes}</span></span>
                  </div>
                  {(canIndicators || canIndividual) && <div className="flex flex-wrap gap-2">
                    {canIndicators && <Button asChild size="sm" className="max-sm:min-h-11"><Link to={`/?${params}`}>Ver indicadores</Link></Button>}
                    {canIndividual && <Button asChild size="sm" variant="outline" className="max-sm:min-h-11"><Link to={`/vinculo-acompanhamento/cadastro-individual?${params}`}>Cadastro individual</Link></Button>}
                  </div>}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const matrixCodes = APS_INDICATOR_GROUPS.primary.codes;

/**
 * Sala de situação por equipe: linhas são as eSF/eAP da unidade, colunas C1–C7, com valor em algarismos tabulares e a
 * classificação (ícone e palavra). Monta sob demanda (uma consulta por indicador, cada coluna carrega e falha sozinha)
 * para não pesar o PEC a cada visita à lista de equipes.
 */
function TeamSituationMatrix({ teams, month, linkTeam }: { teams: PecTeam[]; month: string; linkTeam: boolean }) {
  const primary = teams.filter(team => team.typeCode === "70" || team.typeCode === "76");
  const units = Array.from(new Map(primary.map(team => [team.cnes, team.unitName])).entries());
  const [unit, setUnit] = useState<string>();
  const [requested, setRequested] = useState(false);
  const cnes = unit && units.some(([code]) => code === unit) ? unit : units[0]?.[0];
  const rows = primary.filter(team => team.cnes === cnes);
  const columns = useQueries({
    queries: matrixCodes.map(code => ({
      // Mesma chave do Ranking de Resultado Indicadores Qualidade: as duas telas reaproveitam a consulta.
      queryKey: ["feedback-quality-ranking", cnes, month, code],
      enabled: requested && Boolean(cnes && month),
      retry: false,
      staleTime: 300_000,
      queryFn: ({ signal }: { signal: AbortSignal }) => pecJson<ReportData>("reports/comparativo",
        new URLSearchParams({ cnes: cnes!, month, groupBy: "equipes", code }), signal),
    })),
  });
  if (!units.length) return null;
  const failed = matrixCodes.filter((_, index) => columns[index].error);
  const firstError = columns.find(column => column.error)?.error ?? null;
  return (
    <Card className="min-w-0 shadow-none">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary" aria-hidden="true"><LayoutGrid className="size-5" /></span>
            <div className="min-w-0">
              <CardTitle className="text-base">Situação das equipes por indicador</CardTitle>
              <p className="text-sm text-muted-foreground">eSF e eAP · C1 a C7 · competência {formatCompetence(month)}</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
            {units.length > 1 && <div className="grid min-w-0 flex-1 gap-1 sm:w-64 sm:flex-none">
              <span id="teams-matrix-unit" className="text-xs font-semibold text-muted-foreground">Unidade</span>
              <Select value={cnes} onValueChange={setUnit}>
                <SelectTrigger aria-labelledby="teams-matrix-unit" className="w-full max-sm:min-h-11 [&>span]:min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent>{units.map(([code, name]) => <SelectItem key={code} value={code}>{name}</SelectItem>)}</SelectContent>
              </Select>
            </div>}
            {!requested && <Button type="button" className="max-sm:min-h-11" onClick={() => setRequested(true)}>Montar quadro da unidade</Button>}
          </div>
        </div>
        <ul aria-label="Legenda das faixas" className="flex flex-wrap gap-2">
          {conceptBands.map(band => <li key={band}><ConceptChip concept={band} /></li>)}
        </ul>
      </CardHeader>
      <CardContent className="space-y-3">
        {!requested ? <p role="status" className="text-sm text-muted-foreground">
          O quadro consulta os sete indicadores de cada equipe da unidade no PEC. Monte quando for usar, por exemplo na reunião de equipe.
        </p> : <>
          {failed.length > 0 && <PecErrorNotice error={firstError} title={`Sem resposta do PEC para ${failed.join(", ")}.`}
            onRetry={() => { columns.forEach(column => { if (column.error) void column.refetch(); }); }}
            retrying={columns.some(column => column.isFetching)} />}
          <ScrollCue>
            <Table aria-label="Situação das equipes por indicador">
              <TableHeader><TableRow>
                <TableHead className="sticky left-0 z-10 min-w-40 border-r bg-card">Equipe</TableHead>
                {matrixCodes.map(code => <TableHead key={code} className="min-w-28 text-right" title={INDICATOR_NAMES[code]}>
                  <abbr title={INDICATOR_NAMES[code]} className="no-underline">{code}</abbr>
                </TableHead>)}
              </TableRow></TableHeader>
              <TableBody>{rows.map(team => {
                const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine, competencia: month });
                return <TableRow key={team.ine}>
                  <TableCell className="sticky left-0 z-10 border-r bg-card font-medium">
                    {linkTeam ? <Link to={`/?${params}`} className="text-primary underline underline-offset-4">{team.name}</Link> : team.name}
                    <span className="block text-xs tabular-nums text-muted-foreground">INE {team.ine}</span>
                  </TableCell>
                  {matrixCodes.map((code, index) => {
                    const column = columns[index];
                    if (column.isPending && column.fetchStatus !== "idle") {
                      return <TableCell key={code} className="text-right"><span className="sr-only">Consultando {code}</span>
                        <span aria-hidden="true" className="ml-auto block h-3 w-12 rounded bg-muted motion-safe:animate-pulse" /></TableCell>;
                    }
                    const row = column.data?.sections[0]?.rows.find(item => String(item.ine) === team.ine);
                    const concept = row?.concept == null ? null : String(row.concept);
                    return <TableCell key={code} className="text-right align-top">
                      {typeof row?.value === "number" ? <>
                        <span className="block font-semibold tabular-nums text-foreground">{formatPecNumber.format(row.value)}{row.unit === "%" ? "%" : ""}</span>
                        {conceptStatus(concept) && <ConceptChip concept={concept} className="mt-1" />}
                      </> : <span className="text-xs text-muted-foreground">{column.error ? "—" : row?.assessment ?? "—"}</span>}
                    </TableCell>;
                  })}
                </TableRow>;
              })}</TableBody>
            </Table>
          </ScrollCue>
        </>}
      </CardContent>
    </Card>
  );
}
