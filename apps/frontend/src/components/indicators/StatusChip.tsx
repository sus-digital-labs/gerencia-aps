import { AlertTriangle, BadgeCheck, CheckCircle2, Clock3, CloudOff, FileQuestion, Info, Layers, XCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { pecStatus, type PecResult } from "@/local/pec";

/**
 * Situação com ícone e palavra (a cor nunca é o único sinal). A cor saturada fica no fundo
 * tingido e na borda (tokens status-*); o texto usa a tinta escura da mesma situação para manter contraste AA.
 */
export type StatusTone = "ok" | "warn" | "bad" | "info" | "neutral";

const toneClasses: Record<StatusTone, { icon: LucideIcon; className: string }> = {
  ok: { icon: CheckCircle2, className: "border-status-ok/40 bg-status-ok/10 text-status-ok-text" },
  warn: { icon: AlertTriangle, className: "border-status-warn/70 bg-status-warn/15 text-status-warn-text" },
  bad: { icon: XCircle, className: "border-status-danger/35 bg-status-danger/10 text-destructive-text" },
  info: { icon: Info, className: "border-primary/25 bg-accent text-primary" },
  neutral: { icon: Info, className: "border-border bg-muted text-muted-foreground" },
};

export function StatusChip({ tone, label, icon, className }: {
  tone: StatusTone; label: string; icon?: LucideIcon; className?: string;
}) {
  const { icon: DefaultIcon, className: toneClass } = toneClasses[tone];
  const Icon = icon ?? DefaultIcon;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", toneClass, className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

const concepts: Record<string, { tone: StatusTone; icon: LucideIcon; label: string }> = {
  "ótimo": { tone: "ok", icon: BadgeCheck, label: "Ótimo" },
  bom: { tone: "ok", icon: CheckCircle2, label: "Bom" },
  suficiente: { tone: "warn", icon: AlertTriangle, label: "Suficiente" },
  regular: { tone: "bad", icon: XCircle, label: "Regular" },
};

/** Faixas oficiais do Brasil 360, da pior para a melhor. */
export const conceptBands = ["regular", "suficiente", "bom", "ótimo"] as const;

/** Classificação do indicador (ótimo, bom, suficiente, regular) como chip de situação. */
export function conceptStatus(concept: string | null | undefined) {
  return concept ? concepts[concept] : undefined;
}

export function ConceptChip({ concept, fallback = "—", className }: {
  concept: string | null | undefined; fallback?: string; className?: string;
}) {
  const status = conceptStatus(concept);
  if (!status) return <span className={className}>{concept || fallback}</span>;
  return <StatusChip tone={status.tone} icon={status.icon} label={status.label} className={className} />;
}

/**
 * Tons das situações de apuração do PEC (pecStatus em local/pec.ts). Vermelho fica só para o resultado oficial
 * "Regular": consulta indisponível ou fonte pendente é um problema do sistema, não desempenho da equipe.
 */
export const pecStatusTone: Record<string, StatusTone> = {
  READY: "ok",
  NO_DATA: "neutral",
  API_UNAVAILABLE: "neutral",
  MISSING_REQUIRED_CRITERIA: "warn",
  BLOCKED_BY_DATA_CONTRACT: "warn",
};

const pecStatusIcons: Record<string, LucideIcon> = {
  READY: CheckCircle2,
  NO_DATA: FileQuestion,
  API_UNAVAILABLE: CloudOff,
  MISSING_REQUIRED_CRITERIA: Clock3,
  BLOCKED_BY_DATA_CONTRACT: Clock3,
};

/** Situação da apuração no PEC, igual em cartões e tabelas. Sem resultado: "Indisponível" neutro. */
export function PecStatusChip({ result, emptyLabel = "Aguardando consulta", className }: {
  result: PecResult | undefined; emptyLabel?: string; className?: string;
}) {
  if (!result) return <StatusChip tone="neutral" icon={Clock3} label={emptyLabel} className={className} />;
  if (result.status === "READY" && result.source === "COMPLEMENTO") {
    return <StatusChip tone="info" icon={Layers} label="Fonte complementar" className={className} />;
  }
  return <StatusChip tone={pecStatusTone[result.status] ?? "neutral"} icon={pecStatusIcons[result.status]}
    label={pecStatus[result.status]} className={className} />;
}

export const pendingIcon = Clock3;
