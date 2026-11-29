import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  /** Caminho para agir sobre o número (link ou botão), abaixo do subtítulo. */
  action?: ReactNode;
}

/** Contador do painel: rótulo e número como par termo/valor, superfície plana e ícone no azul lavado. */
export default function StatsCard({ title, value, subtitle, icon: Icon, action }: StatsCardProps) {
  return (
    <Card className="min-w-0 shadow-none">
      <CardContent className="flex items-start justify-between gap-2 p-3 sm:gap-3 sm:p-5">
        <dl className="min-w-0 flex-1">
          <dt className="text-sm font-medium text-muted-foreground">{title}</dt>
          <dd className="mt-1 text-xl font-bold leading-tight tabular-nums text-foreground [overflow-wrap:anywhere] sm:text-2xl">{value}</dd>
          {subtitle && <dd className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</dd>}
          {action && <dd className="mt-2">{action}</dd>}
        </dl>
        {Icon && (
          <div className="hidden shrink-0 rounded-lg bg-accent p-2.5 text-primary min-[400px]:block" aria-hidden="true">
            <Icon className="size-5" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
