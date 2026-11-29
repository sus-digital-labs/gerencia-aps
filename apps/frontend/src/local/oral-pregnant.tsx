import { Info, Smile } from "lucide-react";
import { Link } from "react-router-dom";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { Card, CardContent } from "@/components/ui/card";
import { CardGridSkeleton } from "@/components/loading/skeletons";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/access";
import { canOpenScreen } from "@shared/rbac-access";
import { feedbackScopedHref } from "./feedback";
import { NominalTable } from "./nominal";
import { canOpenNominalForResult, nominalUnavailableTitle } from "./nominal-availability";
import { formatPecNumber, usePecPanel, usePecScope } from "./pec";

const primaryTypes = ["70", "76"];

export function OralHealthPregnantPage() {
  const { user } = useAuth();
  const scope = usePecScope(true, primaryTypes);
  const panel = usePecPanel(scope.team, scope.month, ["C3"]);
  const metric = panel.data?.indicators.find(item => item.code === "C3");
  const result = metric?.history.find(item => item.referenceMonth === scope.month);
  const criteriaList = result?.status === "READY" && "criteria" in result && Array.isArray(result.criteria)
    ? (result.criteria as Array<{ id: string; observedOngoing?: number | null; observedCompleted?: number | null }>)
    : undefined;
  const practiceK = criteriaList?.find(item => item.id === "K");
  const canNominal = hasPermission(user, "page:lista-nominal") && scope.nominalAllowed;
  const nominalReady = canNominal && canOpenNominalForResult("C3", result, scope.month, scope.currentMonth);
  const error = scope.directory.error ?? panel.error;

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Saúde Bucal · Gestantes (recorte C3)"
        subtitle="Acompanhamento odontológico no pré-natal derivado da boa prática K do indicador C3."
        icon={Smile}
        onRefresh={() => void panel.refetch()}
        refreshing={panel.isFetching}
        refreshDisabled={!scope.team}
        back={{ to: feedbackScopedHref("/feedback/saude-bucal", scope.linkParams), label: "Voltar para Saúde Bucal" }}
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

        <p role="note" className="flex items-start gap-2 rounded-xl border bg-muted/60 px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Este recorte assistencial utiliza exclusivamente a boa prática <strong>K</strong> (atendimento odontológico no pré-natal) da coorte de gestantes do indicador{" "}
            {canOpenScreen(user, "/indicador/C3")
              ? <Link to={`/indicador/C3?${scope.linkParams}`} className="font-medium text-primary underline underline-offset-4">C3 · Gestação e Puerpério (eSF/eAP)</Link>
              : <strong>C3 · Gestação e Puerpério</strong>}
            . Não representa um indicador novo da modalidade eSB (B1–B6).
          </span>
        </p>

        {error && (
          <PecErrorNotice
            error={error}
            failedAt={panel.error ? panel.errorUpdatedAt : scope.directory.errorUpdatedAt}
            onRetry={() => void (scope.directory.error ? scope.directory.refetch() : panel.refetch())}
            retrying={scope.directory.isFetching || panel.isFetching}
          />
        )}

        {(scope.directory.isPending || (Boolean(scope.team) && panel.isPending)) && (
          <CardGridSkeleton count={1} label="Consultando acompanhamento odontológico em C3…" />
        )}

        {practiceK && result?.status === "READY" && (
          <Card className="shadow-none">
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 text-sm">
              <div className="rounded-lg bg-muted/60 px-3 py-2">
                <p className="text-xs font-semibold text-muted-foreground">Gestantes em acompanhamento (prática K)</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                  {formatPecNumber.format(practiceK.observedOngoing ?? 0)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/60 px-3 py-2">
                <p className="text-xs font-semibold text-muted-foreground">Coorte encerrada atendida (prática K)</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                  {formatPecNumber.format(practiceK.observedCompleted ?? 0)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/60 px-3 py-2">
                <p className="text-xs font-semibold text-muted-foreground">Denominador C3 no recorte</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                  {formatPecNumber.format(result.denominator)}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {scope.team && nominalReady && (
          <NominalTable
            key={`${scope.team.cnes}/${scope.team.ine}/${scope.month}/C3-K`}
            team={scope.team}
            month={scope.month}
            code="C3"
            initialPractice="K"
            lockedPractice
            summary={result?.status === "READY" ? { numerator: result.numerator, denominator: result.denominator, value: result.value } : undefined}
          />
        )}

        {scope.team && !canNominal && (
          <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            A lista nominal de gestantes não está liberada para o seu perfil nesta equipe.
          </p>
        )}

        {scope.team && canNominal && result && !nominalReady && (
          <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {nominalUnavailableTitle(result.status)}
          </p>
        )}
      </div>
    </div>
  );
}
