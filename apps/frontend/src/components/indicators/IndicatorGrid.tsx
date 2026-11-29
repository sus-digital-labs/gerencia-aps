import { ChevronDown, CloudOff, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import type { PecResult } from "@/local/pec";
import IndicatorCard, { indicatorCardLabel, indicatorCardLinkClass, indicatorName } from "./IndicatorCard";
import { PecErrorNotice } from "./PecErrorNotice";
import { PecStatusChip } from "./StatusChip";

export type IndicatorGridItem = { code: string; name?: string; category: string; result?: PecResult };

/** Códigos em sequência curta: "C2–C7" quando contíguos no mesmo prefixo, senão a lista. */
function codeRange(codes: string[]) {
  const parsed = codes.map(code => /^([A-Z]+)(\d+)$/.exec(code));
  if (codes.length > 2 && parsed.every(Boolean)) {
    const prefix = parsed[0]![1];
    const numbers = parsed.map(match => Number(match![2]));
    const contiguous = parsed.every(match => match![1] === prefix) && numbers.every((value, index) => index === 0 || value === numbers[index - 1] + 1);
    if (contiguous) return `${codes[0]}–${codes.at(-1)}`;
  }
  return codes.join(", ");
}

/**
 * Grade de indicadores: resultados apurados primeiro, com o peso do cartão; os indicadores sem resultado no recorte
 * viram um único aviso compacto (com o motivo de cada um num detalhe recolhível), para o único número real não ficar
 * enterrado entre cartões vazios. Uma limitação repetida em vários cartões aparece uma vez, acima da grade.
 */
export function IndicatorGrid({ items, linkFor, onRetry, retrying = false, failedAt, className }: {
  items: IndicatorGridItem[];
  /** Destino do cartão quando a tela de detalhe está liberada para o perfil; null deixa o cartão sem link. */
  linkFor: (code: string) => string | null;
  onRetry?: () => void;
  retrying?: boolean;
  failedAt?: number;
  className?: string;
}) {
  const ready = items.filter(item => item.result?.status === "READY");
  const missing = items.filter(item => item.result?.status !== "READY");
  const limitations = new Map<string, number>();
  for (const item of ready) {
    if (item.result?.status === "READY" && item.result.limitation) {
      limitations.set(item.result.limitation, (limitations.get(item.result.limitation) ?? 0) + 1);
    }
  }
  const shared = [...limitations].filter(([, count]) => count > 1).map(([text]) => text);
  const unavailable = missing.filter(item => item.result?.status === "API_UNAVAILABLE").length;

  return (
    <div className="space-y-4">
      {shared.map(text => (
        <p key={text} className="flex items-start gap-2 rounded-xl border bg-card p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span><span className="font-semibold text-foreground">Limitação comum a estes indicadores: </span>{text}</span>
        </p>
      ))}
      {ready.length > 0 && <div className={cn("grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3", className)}>
        {ready.map(item => {
          const name = indicatorName(item.code, item.name);
          const hideLimitation = item.result?.status === "READY" && Boolean(item.result.limitation && shared.includes(item.result.limitation));
          const card = <IndicatorCard code={item.code} pec={{ name, category: item.category, result: item.result }} hideLimitation={hideLimitation} />;
          const href = linkFor(item.code);
          return href
            ? <Link key={item.code} className={indicatorCardLinkClass} to={href} aria-label={indicatorCardLabel(item.code, name, item.result)}>{card}</Link>
            : <div key={item.code} className="min-w-0">{card}</div>;
        })}
      </div>}
      {missing.length > 0 && <MissingIndicators items={missing} linkFor={linkFor} onRetry={onRetry} retrying={retrying}
        failedAt={failedAt} allUnavailable={unavailable === missing.length} />}
    </div>
  );
}

function MissingIndicators({ items, linkFor, onRetry, retrying, failedAt, allUnavailable }: {
  items: IndicatorGridItem[]; linkFor: (code: string) => string | null; onRetry?: () => void; retrying: boolean;
  failedAt?: number; allUnavailable: boolean;
}) {
  const codes = items.map(item => item.code);
  const count = `${items.length} ${items.length === 1 ? "indicador" : "indicadores"}`;
  const reasons = [...new Set(items.map(item => item.result && item.result.status !== "READY" ? item.result.reason : null).filter(Boolean))];
  const list = (
    <details className="group/details rounded-lg border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
        Ver o motivo de cada indicador
        <ChevronDown className="size-4 shrink-0 transition-transform group-open/details:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="divide-y border-t">
        {items.map(item => {
          const name = indicatorName(item.code, item.name);
          const href = linkFor(item.code);
          const reason = item.result && item.result.status !== "READY" ? item.result.reason : null;
          return (
            <li key={item.code} data-indicator-code={item.code} data-pec-status={item.result?.status} className="space-y-1 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {href
                  ? <Link to={href} className="font-semibold text-primary underline underline-offset-4">{item.code} · {name}</Link>
                  : <span className="font-semibold text-foreground">{item.code} · {name}</span>}
                <PecStatusChip result={item.result} />
              </div>
              {reason && reasons.length > 1 && <p className="text-muted-foreground">{reason}</p>}
            </li>
          );
        })}
      </ul>
    </details>
  );
  if (allUnavailable) {
    return (
      <PecErrorNotice tone="neutral" title={`${count} sem consulta no PEC (${codeRange(codes)})`} error={null} onRetry={onRetry}
        retrying={retrying} failedAt={failedAt}>
        {reasons.length === 1 && <p className="text-foreground">{reasons[0]}</p>}
        <div className="pt-2">{list}</div>
      </PecErrorNotice>
    );
  }
  return (
    <section aria-label="Indicadores sem resultado" className="space-y-2 rounded-xl border bg-card p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-foreground">
        <CloudOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {count} sem resultado no recorte ({codeRange(codes)})
      </p>
      {reasons.length === 1 && <p className="text-muted-foreground">{reasons[0]}</p>}
      {list}
    </section>
  );
}
