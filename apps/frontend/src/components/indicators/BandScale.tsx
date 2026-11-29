import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { conceptBands, conceptStatus } from "./StatusChip";

const bandClasses = {
  ok: "border-status-ok/60 bg-status-ok/10 text-status-ok-text",
  warn: "border-status-warn/80 bg-status-warn/15 text-status-warn-text",
  bad: "border-status-danger/50 bg-status-danger/10 text-destructive-text",
  info: "border-primary/40 bg-accent text-primary",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;

/**
 * Escala das faixas oficiais (Regular → Suficiente → Bom → Ótimo) com a posição da equipe marcada por ícone e palavra.
 * Os pontos de corte de cada indicador estão na nota metodológica; a faixa vem calculada pelo servidor.
 */
export function BandScale({ concept, className }: { concept: string | null | undefined; className?: string }) {
  const current = conceptStatus(concept) ? concept : null;
  return (
    <ol aria-label="Faixas de classificação" className={cn("grid grid-cols-2 gap-1 sm:grid-cols-4", className)}>
      {conceptBands.map(band => {
        const status = conceptStatus(band)!;
        const active = band === current;
        const Icon = status.icon;
        return (
          <li key={band} aria-current={active ? "true" : undefined}
            className={cn("flex min-w-0 flex-col items-center gap-0.5 rounded-lg border px-1 py-2 text-center text-xs",
              active ? cn(bandClasses[status.tone], "font-semibold") : "border-border bg-card text-muted-foreground")}>
            <span className="flex items-center gap-1"><Icon className="size-3.5 shrink-0" aria-hidden="true" />{status.label}</span>
            {active && <span className="flex items-center gap-0.5 font-medium"><MapPin className="size-3 shrink-0" aria-hidden="true" />Equipe aqui</span>}
          </li>
        );
      })}
    </ol>
  );
}
