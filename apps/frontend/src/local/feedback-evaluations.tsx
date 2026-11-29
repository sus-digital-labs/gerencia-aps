import { useQuery } from "@tanstack/react-query";
import { AlertCircle, HeartHandshake, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/_core/hooks/useAuth";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatsRowSkeleton } from "@/components/loading/skeletons";
import type { readAttendanceEvaluations } from "../../../backend/local/analytics/cvat-complements";
import { EmptyValue, PageHeader, feedbackScopedHref } from "./feedback";
import { formatPecNumber, pecJson, usePecScope } from "./pec";

type Evaluations = ReturnType<typeof readAttendanceEvaluations>;
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
const metricHead = "h-auto py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground";
const metricCell = "px-2 py-3 text-right text-2xl font-bold leading-tight tabular-nums text-foreground";

export function FeedbackEvaluationsPage() {
  const scope = usePecScope();
  const { user } = useAuth();
  const { team, month } = scope;
  const report = useQuery({
    queryKey: ["pec-attendance-evaluations", team?.cnes, team?.ine, month],
    queryFn: ({ signal }) => {
      if (!team) throw new Error("Selecione uma equipe.");
      const query = new URLSearchParams({ cnes: team.cnes, ine: team.ine, month });
      return pecJson<Evaluations>("territorial/avaliacoes", query, signal);
    },
    enabled: Boolean(team && month), retry: false,
  });
  const row = report.data?.status === "AVAILABLE" ? report.data : undefined;
  const [year, monthNumber] = month.split("-");
  const competence = month ? `${monthNumber}/${year}` : "";
  return <section className="bg-background px-4 py-6 sm:px-8">
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader back={{ to: feedbackScopedHref("/feedback/vinculo-acompanhamento", scope.linkParams), label: "Voltar para Vínculo e Acompanhamento" }}
        icon={HeartHandshake} title="Avaliação do atendimento"
        note="Participação na avaliação do Meu SUS Digital por equipe e competência." />
      <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
        teams={scope.unitTeams.map(item => ({ id: item.ine, name: item.name }))} onReset={scope.reset}
        pecScope maxCompetence={scope.currentMonth} />
      {scope.directory.isPending && <StatsRowSkeleton count={3} label="Carregando unidades e equipes…" />}
      {scope.directory.error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{scope.directory.error.message}</p>}
      {scope.directory.isSuccess && !team && <p role="status">Nenhuma equipe disponível para seus relatórios.</p>}
      {team && report.isPending && <StatsRowSkeleton count={3} label="Consultando avaliações da competência…" />}
      {report.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-text">
        <XCircle aria-hidden="true" className="size-4 shrink-0" />{report.error.message}
        <Button type="button" variant="outline" className="min-h-11 text-foreground sm:min-h-9" onClick={() => void report.refetch()}>Tentar novamente</Button>
      </div>}
      {team && report.data && <Card>
        <CardContent className="space-y-4 p-4">
          {/* Competência, unidade e equipe já estão nos filtros: aqui ficam numa linha de contexto, e a tabela traz só os três números. */}
          <p className="text-sm text-muted-foreground">Competência <span className="tabular-nums">{competence}</span> · {team.unitName} · {team.name}</p>
          <Table aria-label="Avaliação do atendimento" className="table-fixed">
            <TableHeader><TableRow className="hover:bg-transparent">
              <TableHead scope="col" className={metricHead}>Atendimentos</TableHead>
              <TableHead scope="col" className={metricHead}>Avaliações</TableHead>
              <TableHead scope="col" className={metricHead}>Percentual de avaliações</TableHead>
            </TableRow></TableHeader>
            <TableBody>{row ? <TableRow className="hover:bg-transparent">
              <TableCell className={metricCell}>{formatPecNumber.format(row.attendanceCount)}</TableCell>
              <TableCell className={metricCell}>{formatPecNumber.format(row.evaluations)}</TableCell>
              <TableCell className={metricCell}>{row.attendanceCount > 0 ? percent.format(row.evaluations / row.attendanceCount) : <EmptyValue />}</TableCell>
            </TableRow> : <TableRow className="hover:bg-transparent"><TableCell colSpan={3}>
              {report.data.status === "INVALID_SOURCE"
                ? <p role="alert" className="flex items-start gap-1.5 py-3 text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />O arquivo de complementos precisa ser corrigido antes da consulta.</p>
                : <p role="status" className="flex items-start gap-1.5 py-3 text-muted-foreground"><AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Sem fonte de avaliações para a equipe e a competência selecionadas.</p>}
            </TableCell></TableRow>}</TableBody>
          </Table>
          {row && <p className="text-sm text-muted-foreground">{row.source.authority} · {row.source.document}
            {" · Cobertura até "}<span className="tabular-nums">{row.source.coveredThrough.split("-").reverse().join("/")}</span></p>}
          {user?.role === "admin" && <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 sm:min-h-0" to="/administracao/importar-dados">
            Importar complementos do CVAT
          </Link>}
        </CardContent>
      </Card>}
    </div>
  </section>;
}
