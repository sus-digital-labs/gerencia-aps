import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Coins, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import type { FinancialSummaryReport } from "@shared/aps-financial";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { ConceptChip, PecStatusChip } from "@/components/indicators/StatusChip";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CardGridSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import { useAuth } from "@/_core/hooks/useAuth";
import { feedbackScopedHref } from "./feedback";
import { formatPecNumber, pecJson, usePecScope } from "./pec";

type FinancialResponse = FinancialSummaryReport & {
  scope: { cnes: string; ine: string; referenceMonth: string };
  sourceThrough: string | null;
};

export function FinancialSummaryPage() {
  const { user } = useAuth();
  const scope = usePecScope(true);
  const query = useQuery({
    queryKey: ["financial-summary", scope.team?.cnes, scope.team?.ine, scope.month],
    enabled: Boolean(scope.team && scope.month),
    queryFn: ({ signal }) => pecJson<FinancialResponse>("financial-summary", new URLSearchParams({
      cnes: scope.team!.cnes,
      ine: scope.team!.ine,
      month: scope.month,
    }), signal),
    retry: false,
    staleTime: 60_000,
  });

  const error = scope.directory.error ?? query.error;

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Resumo Financeiro APS (Portaria GM/MS 3.493/2024)"
        subtitle="Classificação técnica por faixas e inventário transparente de parâmetros externos exigidos para cálculo monetário."
        icon={Coins}
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
        refreshDisabled={!scope.team}
        back={{ to: feedbackScopedHref("/feedback/indicadores-aps", scope.linkParams), label: "Voltar para Indicadores APS" }}
      />
      <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        <GlobalFilters
          filters={scope.filters}
          onFilterChange={scope.update}
          units={scope.units}
          teams={scope.unitTeams.map(item => ({ id: item.ine, name: item.name }))}
          onReset={scope.reset}
          pecScope
          maxCompetence={scope.currentMonth}
        />

        {error && (
          <PecErrorNotice
            error={error}
            failedAt={query.error ? query.errorUpdatedAt : scope.directory.errorUpdatedAt}
            onRetry={() => void (scope.directory.error ? scope.directory.refetch() : query.refetch())}
            retrying={scope.directory.isFetching || query.isFetching}
          />
        )}

        {(scope.directory.isPending || (Boolean(scope.team) && query.isPending)) && (
          <div className="space-y-4">
            <CardGridSkeleton count={4} />
            <TableSkeleton rows={5} columns={4} label="Calculando faixas da Portaria GM/MS 3.493/2024…" />
          </div>
        )}

        {query.data && (
          <>
            <Card className="border-status-warn/60 bg-status-warn/10 shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base text-status-warn-text">
                  <Lock className="size-4 shrink-0" aria-hidden="true" />
                  Estimativa em R$ bloqueada por ausência de parâmetros financeiros oficiais
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-foreground">
                <p>{query.data.estimationReason}</p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  {query.data.missingParameters.map(item => <li key={item}>{item}</li>)}
                </ul>
                {user?.role === "admin" && (
                  <p className="pt-1">
                    <Link to="/administracao/importar-dados" className="font-medium text-primary underline underline-offset-4">
                      Abrir Importar dados (complementos SIAPS)
                    </Link>
                  </p>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Card className="shadow-none"><CardContent className="p-3">
                <p className="text-xs font-semibold text-muted-foreground">Faixa Ótimo</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-status-ok-text">{query.data.bandCounts["ótimo"]}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-3">
                <p className="text-xs font-semibold text-muted-foreground">Faixa Bom</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-primary">{query.data.bandCounts.bom}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-3">
                <p className="text-xs font-semibold text-muted-foreground">Faixa Suficiente</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-status-warn-text">{query.data.bandCounts.suficiente}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-3">
                <p className="text-xs font-semibold text-muted-foreground">Faixa Regular</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-destructive-text">{query.data.bandCounts.regular}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-3">
                <p className="text-xs font-semibold text-muted-foreground">Indisponíveis</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-muted-foreground">{query.data.bandCounts.unavailable}</p>
              </CardContent></Card>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {query.data.components.map(comp => (
                <Card key={comp.id} className="shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">{comp.title}</CardTitle>
                      <Badge variant="outline">Sem valor R$ calculável</Badge>
                    </div>
                    <CardDescription>{comp.normativeReference}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <p className="font-semibold text-foreground">
                      Repasse financeiro estimado: <span className="text-muted-foreground">Bloqueado (parâmetros pendentes)</span>
                    </p>
                    <ul className="space-y-1 text-muted-foreground">
                      {comp.missingParameters.map(param => (
                        <li key={param} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-warn-text" aria-hidden="true" />
                          <span>{param}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card className="overflow-hidden shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Classificação dos indicadores apurados no PEC local</CardTitle>
                <CardDescription>Enquadramento qualitativo por indicador para subsidiar acompanhamento de metas antes do fechamento federal.</CardDescription>
              </CardHeader>
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Indicador</TableHead>
                  <TableHead className="text-right">Resultado</TableHead>
                  <TableHead>Faixa Portaria 3.493</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {query.data.indicators.map(row => (
                    <TableRow key={row.code}>
                      <TableCell className="font-medium">{row.code} · {row.name}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {typeof row.value === "number" ? `${formatPecNumber.format(row.value)}%` : "—"}
                      </TableCell>
                      <TableCell>
                        {row.concept ? <ConceptChip concept={row.concept} /> : <PecStatusChip result={{ status: row.status as "NO_DATA" }} emptyLabel="Pendente" />}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
