import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CloudOff, MessageCircleQuestion, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PecHttpError } from "@/local/pec";

/** Causa provável em linguagem do serviço, a partir do status HTTP da rota local. */
function likelyCause(error: Error) {
  if (error instanceof PecHttpError) {
    if (error.status === 403) return "Seu perfil ou a lotação no PEC não libera este recorte.";
    if (error.status === 504) return "O PEC demorou a responder; o processamento pode estar em andamento.";
    if (error.status >= 500) return "A cópia local do PEC não respondeu agora.";
  }
  if (error instanceof TypeError) return "O serviço local não respondeu; confira a conexão.";
  return null;
}

const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Abre a doca da Deda pelo botão de canto já presente na página (sem depender do estado interno dela). */
function useDedaOpener() {
  const [available, setAvailable] = useState(false);
  useEffect(() => { setAvailable(Boolean(document.querySelector("button.deda-corner"))); }, []);
  const open = () => {
    const corner = document.querySelector<HTMLButtonElement>("button.deda-corner");
    if (corner) corner.click();
    else window.dispatchEvent(new CustomEvent("deda:open"));
  };
  return { available, open };
}

/**
 * Falha de uma consulta ao PEC num bloco: o problema, a causa provável, a hora da tentativa, "Tentar novamente"
 * e "Perguntar à Deda". Segue o padrão da lista nominal (role="alert" + nova tentativa) e não derruba o resto da tela.
 */
export function PecErrorNotice({ error, title, onRetry, retrying = false, failedAt, staleData = false, tone = "error", className, children }: {
  error?: Error | null;
  /** "neutral": a fonte do PEC não respondeu para alguns indicadores; é situação do sistema, não da equipe. */
  tone?: "error" | "neutral";
  title?: string;
  onRetry?: () => void;
  retrying?: boolean;
  /** Momento da última tentativa (ms), para dizer quando falhou. */
  failedAt?: number;
  /** Ainda há linhas da última consulta bem-sucedida na tela. */
  staleData?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const deda = useDedaOpener();
  const cause = error ? likelyCause(error) : null;
  const neutral = tone === "neutral";
  const Icon = neutral ? CloudOff : AlertTriangle;
  return (
    <div role={neutral ? "status" : "alert"} className={cn("flex flex-wrap items-start gap-3 rounded-xl border bg-card p-4 text-sm",
      neutral ? "border-border" : "border-status-danger/35", className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", neutral ? "text-muted-foreground" : "text-destructive-text")} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className={cn("font-semibold", neutral ? "text-foreground" : "text-destructive-text")}>{title ?? error?.message ?? "A consulta ao PEC falhou."}</p>
        {title && error?.message && <p className="text-foreground">{error.message}</p>}
        {cause && <p className="text-muted-foreground">{cause}</p>}
        {children}
        {staleData && <p className="text-muted-foreground">Os dados exibidos abaixo são da última consulta bem-sucedida.</p>}
        {failedAt ? <p className="text-xs tabular-nums text-muted-foreground">Última tentativa às {timeFormat.format(failedAt)}.</p> : null}
      </div>
      {(onRetry || deda.available) && <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        {onRetry && <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" disabled={retrying} onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" /> {retrying ? "Tentando…" : "Tentar novamente"}
        </Button>}
        {deda.available && <Button type="button" variant="ghost" size="sm" className="text-primary max-sm:min-h-11" onClick={deda.open}>
          <MessageCircleQuestion className="size-4" aria-hidden="true" /> Perguntar à Deda
        </Button>}
      </div>}
    </div>
  );
}
