import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils"

/**
 * Selo em pílula (DESIGN chip-status). As variantes de situação (ok, warn, danger, info) pedem um ícone lucide
 * com aria-hidden e uma palavra ("Atendido", "Pendente", "Ausente", "Defasado"): a cor nunca aparece sozinha.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "text-foreground",
        ok: "border-status-ok/40 bg-status-ok/12 text-status-ok-text",
        warn: "border-status-warn/60 bg-status-warn/15 text-status-warn-text",
        danger: "border-status-danger/40 bg-status-danger/10 text-destructive-text",
        info: "border-primary/20 bg-accent text-accent-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({
  className,
  variant,
  ...props
}: BadgeProps) {
  return (<span className={cn(badgeVariants({ variant }), className)} {...props} />);
}

export { Badge, badgeVariants }
