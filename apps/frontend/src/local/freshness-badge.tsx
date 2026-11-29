import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, DatabaseZap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bone } from "@/components/loading/skeletons";
import { cn } from "@/lib/utils";
import type { PecFreshness, PecProcessingRun } from "../../../backend/local/freshness";
import { pecJson } from "./pec";

const date = (value: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—";
const dateTime = (value: string | null) => value
  ? `${date(value)}${value.length > 10 ? ` às ${value.slice(11, 16)}` : ""}`
  : "—";
/** Mês e ano de um dia AAAA-MM-DD: "10/2025" (ou "10/25" no selo compacto defasado, que divide espaço com a palavra). */
const monthYear = (value: string, shortYear = false) => `${value.slice(5, 7)}/${shortYear ? value.slice(2, 4) : value.slice(0, 4)}`;

/** Hora de um horário AAAA-MM-DDTHH:MM; quando cai noutro dia que o início, leva a data junto. */
const endTime = (start: string, end: string) => end.slice(0, 10) === start.slice(0, 10) ? end.slice(11, 16) : dateTime(end);

/**
 * A rodada noturna mais recente em uma frase com palavra de situação: concluída, interrompida (com a etapa que o PEC
 * registrou) ou sem conclusão. É a pista que a administração do PEC precisa para achar o erro no log da madrugada.
 */
function ProcessingRunLine({ run, lastCompletedAt }: { run: PecProcessingRun; lastCompletedAt: string | null }) {
  const started = dateTime(run.startedAt);
  const lastFull = lastCompletedAt
    ? <> Última rodada completa: {dateTime(lastCompletedAt)}.</>
    : <> Nenhuma rodada completa registrada.</>;
  if (run.completedAt) {
    return <p className="tabular-nums" data-part="pec-freshness-run">Último processamento do PEC: <strong className="font-semibold">Concluído</strong> em {started}, terminou às {endTime(run.startedAt, run.completedAt)}.</p>;
  }
  if (run.interruptedStage) {
    return (
      <p className="tabular-nums" data-part="pec-freshness-run">
        Último processamento do PEC: <strong className="font-semibold">Interrompido</strong> em {started}, na etapa “{run.interruptedStage}”.{lastFull}
      </p>
    );
  }
  return (
    <p className="tabular-nums" data-part="pec-freshness-run">
      Último processamento do PEC: iniciado em {started}, <strong className="font-semibold">sem conclusão</strong> registrada.{lastFull}
    </p>
  );
}

/** Acima deste atraso o celular ganha a faixa de aviso sob o cabeçalho, com a data completa. */
const NOTICE_LAG_DAYS = 30;

export function usePecFreshness(enabled = true) {
  return useQuery({
    queryKey: ["pec-freshness"],
    queryFn: ({ signal }) => pecJson<PecFreshness>("freshness", undefined, signal),
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    retry: false,
  });
}

// No celular (selo compacto) o recuo é menor: menu, logo e selo cabem numa linha a partir de 320px.
const pillClass = (compact: boolean) => cn(
  "inline-flex items-center rounded-full border py-1 text-xs font-medium tabular-nums whitespace-nowrap",
  compact ? "gap-1 px-2" : "gap-1.5 px-2.5",
);
const focusClass = "pointer-coarse:min-h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * Até quando os números do painel vão. Indicadores, visitas e relatórios vêm do processamento do PEC; quando ele
 * atrasa em relação às fichas recebidas, o selo fica amarelo, diz "Defasado" e explica a diferença.
 * O ano aparece sempre, também no celular: um retrato de um ano atrás não pode parecer do mês passado.
 */
export function PecFreshnessBadge({ compact = false }: { compact?: boolean }) {
  const { data, isPending, isError, isFetching, refetch } = usePecFreshness();
  // Enquanto carrega, o selo reserva o próprio lugar: o cabeçalho não pula quando a data chega.
  if (isPending) return <Bone className={cn("h-6 rounded-full", compact ? "w-20" : "w-56")} />;
  if (isError) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(pillClass(compact), focusClass, "border-border bg-muted text-muted-foreground")}
            aria-label="Data de processamento indisponível. Abrir detalhes e tentar novamente."
            data-part="pec-freshness-unavailable"
          >
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            {compact
              ? <span><span aria-hidden="true">Indisponível</span><span className="sr-only">Data de processamento indisponível</span></span>
              : <span>Data de processamento indisponível</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" collisionPadding={16} className="w-[min(20rem,calc(100vw-2rem))] space-y-2 text-xs leading-relaxed">
          <p>Não foi possível consultar a atualidade do processamento do PEC no momento.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn("size-3.5", isFetching && "motion-safe:animate-spin")} aria-hidden="true" />
            {isFetching ? "Verificando…" : "Tentar novamente"}
          </Button>
        </PopoverContent>
      </Popover>
    );
  }
  if (!data?.factsThrough) {
    const hasOriginDetails = Boolean(
      data && (data.formsThrough || data.attendancesThrough || data.lastRun || data.processedAt || data.lastCompletedAt),
    );
    if (hasOriginDetails && data) {
      return (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(pillClass(compact), focusClass, "border-border bg-muted text-muted-foreground")}
              aria-label="Data de processamento indisponível nas tabelas de fatos. Abrir detalhes das fontes de origem."
              data-part="pec-freshness-unavailable"
            >
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              {compact
                ? <span><span aria-hidden="true">Indisponível</span><span className="sr-only">Data de processamento indisponível</span></span>
                : <span>Data de processamento indisponível</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" collisionPadding={16} className="w-[min(20rem,calc(100vw-2rem))] space-y-1 text-xs leading-relaxed">
            <p>Ainda não há data processada nas tabelas de fatos do PEC, mas existem registros nas fontes de origem.</p>
            <p className="tabular-nums">Última ficha de visita recebida: {dateTime(data.formsThrough)}. Último atendimento: {dateTime(data.attendancesThrough)}.</p>
            {data.lastRun
              ? <ProcessingRunLine run={data.lastRun} lastCompletedAt={data.lastCompletedAt} />
              : data.processedAt && <p className="tabular-nums">Último processamento registrado: {dateTime(data.processedAt)}.</p>}
          </PopoverContent>
        </Popover>
      );
    }
    return (
      <span className={cn(pillClass(compact), "border-border bg-muted text-muted-foreground")} data-part="pec-freshness-unavailable">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
        {compact
          ? <span><span aria-hidden="true">Indisponível</span><span className="sr-only">Data de processamento indisponível</span></span>
          : <span>Data de processamento indisponível</span>}
      </span>
    );
  }
  const Icon = data.stale ? AlertTriangle : DatabaseZap;
  const fullDate = date(data.factsThrough);
  // Etapa da última rodada interrompida: só conta quando a rodada não concluiu.
  const stoppedAt = data.lastRun && !data.lastRun.completedAt ? data.lastRun.interruptedStage : null;
  const label = data.stale ? `Dados defasados: processados até ${fullDate}` : `Dados processados até ${fullDate}`;
  // Abaixo de 360px o selo defasado guarda só a palavra; a data completa fica no aviso sob o cabeçalho e no rótulo.
  const compactLabel = data.stale
    ? <>Defasado<span className="max-[359px]:hidden"> · {monthYear(data.factsThrough, true)}</span></>
    : `até ${monthYear(data.factsThrough)}`;
  const tone = data.stale
    ? "border-status-warn bg-status-warn/15 text-status-warn-text"
    : "border-border bg-muted text-muted-foreground";
  return (
    // Popover em vez de tooltip: abre com toque no celular e com Enter ou espaço no teclado.
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(pillClass(compact), focusClass, tone)}
          aria-label={`${label}.${data.stale ? ` Atraso de ${data.lagDays} dias em relação às fichas recebidas.` : ""}${stoppedAt ? ` Processamento interrompido na etapa ${stoppedAt}.` : ""}`}
          data-part="pec-freshness"
        >
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{compact ? compactLabel : label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="w-[min(20rem,calc(100vw-2rem))] space-y-1 text-xs leading-relaxed">
        <p>Indicadores, visitas e relatórios usam o processamento do PEC, que vai até <strong className="tabular-nums">{fullDate}</strong>.</p>
        <p className="tabular-nums">Última ficha de visita recebida: {dateTime(data.formsThrough)}. Último atendimento: {dateTime(data.attendancesThrough)}.</p>
        {data.lastRun
          ? <ProcessingRunLine run={data.lastRun} lastCompletedAt={data.lastCompletedAt} />
          : data.processedAt && <p className="tabular-nums">Último processamento registrado: {dateTime(data.processedAt)}.</p>}
        {data.stale && (
          <p className="font-semibold">
            {stoppedAt
              ? `O processamento está ${data.lagDays} dias atrás das fichas e parou na etapa “${stoppedAt}”: os números recentes ainda não aparecem. Peça à administração do PEC para conferir o log dessa etapa na madrugada e reprocessar.`
              : `O processamento está ${data.lagDays} dias atrás das fichas: os números recentes ainda não aparecem. Peça à administração do PEC para rodar o processamento.`}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Faixa de uma linha sob o cabeçalho quando o atraso passa de um mês: palavra, ícone e data completa com o ano,
 * para quem está em campo pelo celular e vê só o selo compacto.
 */
export function PecFreshnessNotice({ className }: { className?: string }) {
  const { data } = usePecFreshness();
  if (!data?.factsThrough || !data.stale || (data.lagDays ?? 0) <= NOTICE_LAG_DAYS) return null;
  return (
    <div role="note" className={cn("flex items-start gap-2 border-b border-status-warn/60 bg-status-warn/15 px-4 py-2 text-xs leading-snug text-status-warn-text", className)}>
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 tabular-nums">
        <strong className="font-semibold">Defasado:</strong> os números vão até {date(data.factsThrough)}, {data.lagDays} dias atrás das fichas recebidas.
      </p>
    </div>
  );
}
