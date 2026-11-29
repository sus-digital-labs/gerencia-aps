import type { ReactNode } from "react";
import { ArrowLeft, RefreshCw, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

/**
 * Cabeçalho único das telas de indicadores e equipes: voltar, ícone, título (h1), subtítulo, ações e Atualizar.
 * A atualidade dos dados ("Dados processados até…") já aparece no cabeçalho da aplicação e não se repete aqui.
 */
export function PageHeader({ title, subtitle, icon: Icon, back, onRefresh, refreshing = false, refreshDisabled = false, actions, children }: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  back?: { to: string; label: string };
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshDisabled?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {back && <Button variant="ghost" size="icon" className="shrink-0 max-sm:size-11" asChild>
              <Link to={back.to} aria-label={back.label} title={back.label}><ArrowLeft className="size-5" aria-hidden="true" /></Link>
            </Button>}
            {Icon && <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary" aria-hidden="true">
              <Icon className="size-5" />
            </span>}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere] lg:text-3xl">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
            </div>
          </div>
          {(actions || onRefresh) && <div className="flex flex-wrap items-center gap-2">
            {actions}
            {onRefresh && <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" disabled={refreshDisabled || refreshing} onClick={onRefresh}>
              <RefreshCw className={`size-4 ${refreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" /> Atualizar
            </Button>}
          </div>}
        </div>
        {children}
      </div>
    </header>
  );
}
