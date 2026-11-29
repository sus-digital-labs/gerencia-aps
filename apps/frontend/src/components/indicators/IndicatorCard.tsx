import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { INDICATOR_NAMES, isIndicatorCode } from "@shared/aps-indicators";
import { formatPecNumber, formatPecValue, pecStatus, type PecResult } from "@/local/pec";
import IndicatorGauge from "./IndicatorGauge";
import { ConceptChip, conceptStatus, PecStatusChip } from "./StatusChip";

type IndicatorCardProps = {
  code: string;
  pec?: { name: string; category: string; result?: PecResult };
  /** Esconde a limitação do cartão quando a grade já a mostra uma vez para o grupo inteiro. */
  hideLimitation?: boolean;
};

type ReadyResult = Extract<PecResult, { status: "READY" }>;

/** Cor saturada da situação: só no arco do medidor (decorativo, aria-hidden). O texto usa a tinta. */
const arcColors: Record<string, string> = {
  "ótimo": "var(--sb360-surface-green)",
  bom: "var(--sb360-surface-green)",
  suficiente: "var(--sb360-surface-yellow)",
  regular: "var(--sb360-surface-red)",
};

/**
 * Classes para o <Link> que envolve o cartão quando a tela de detalhe está liberada: o link
 * carrega o foco visível e o realce; o cartão sozinho não parece clicável. min-w-0 deixa o
 * nome truncar dentro da coluna da grade no celular em vez de alargar a página.
 */
export const indicatorCardLinkClass =
  "group block h-full min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export function indicatorName(code: string, name?: string) {
  return name ?? (isIndicatorCode(code) ? INDICATOR_NAMES[code] : code);
}

/** Numerador e denominador em palavras, conforme a unidade do resultado. */
export function indicatorCountText(result: ReadyResult) {
  const numerator = formatPecNumber.format(result.numerator);
  const denominator = formatPecNumber.format(result.denominator);
  if (result.unit === "percent") return `${numerator} de ${denominator} atendem ao critério`;
  if (result.unit === "per_person") return `${numerator} registros · ${denominator} ${result.denominator === 1 ? "pessoa" : "pessoas"}`;
  return `Numerador ${numerator} · denominador ${denominator}`;
}

/** Nome acessível do cartão: código, nome, valor e situação (sem ler a limitação e os enfeites). */
export function indicatorCardLabel(code: string, name: string, result: PecResult | undefined) {
  if (!result) return `${code} · ${name}: aguardando consulta`;
  if (result.status !== "READY") return `${code} · ${name}: ${pecStatus[result.status]}`;
  const concept = conceptStatus(result.concept)?.label;
  return `${code} · ${name}: ${formatPecValue(result)}${concept ? `, ${concept}` : ""}. ${indicatorCountText(result)}`;
}

export default function IndicatorCard({ code, pec, hideLimitation = false }: IndicatorCardProps) {
  const result = pec?.result;
  const ready = result?.status === "READY" ? result : undefined;
  const arcColor = (ready?.concept && arcColors[ready.concept]) || "var(--primary)";
  const category = pec?.category;
  const name = indicatorName(code, pec?.name);
  return (
    <Card data-indicator-code={code} data-pec-status={result?.status}
      className="h-full min-w-0 overflow-hidden shadow-none transition-colors group-hover:border-primary/60">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-bold text-foreground">{code}</span>
              {category && <Badge className="border-transparent bg-secondary text-secondary-foreground shadow-none hover:bg-secondary">{category}</Badge>}
            </div>
            {/* Duas linhas reservadas: C4, C5 e C6 começam igual e precisam do nome inteiro para se distinguir. */}
            <p className="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-muted-foreground" title={name}>{name}</p>
          </div>
          {ready?.unit === "percent" && <div aria-hidden="true" className="shrink-0">
            <IndicatorGauge value={ready.value} color={arcColor} size={70} showLabel={false} />
          </div>}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <PecStatusChip result={result} />
          {ready && conceptStatus(ready.concept) && <ConceptChip concept={ready.concept} />}
        </div>
        {ready ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
              <p className="text-2xl font-bold leading-tight tabular-nums text-foreground">{formatPecValue(ready)}</p>
              <p className="text-xs tabular-nums text-muted-foreground">{indicatorCountText(ready)}</p>
            </div>
            {ready.limitation && !hideLimitation && <p className="text-xs text-muted-foreground">{ready.limitation}</p>}
          </>
        ) : result && result.status !== "READY" ? <p className="text-sm text-muted-foreground">{result.reason}</p> : null}
      </CardContent>
    </Card>
  );
}
