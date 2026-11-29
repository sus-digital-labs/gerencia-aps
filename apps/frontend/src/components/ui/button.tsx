import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  // Foco: anel azul de 2px com recuo da cor da página, visível também sobre o fundo azul do botão primário.
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-card hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/**
 * Alvo de toque no celular (PRODUCT: campo, luva, sol): com ponteiro grosso o botão cresce para 40–44px.
 * No desktop a densidade de 36px (DESIGN) não muda. Quem fixa a própria altura (h-*, size-*, min-h-*) mantém
 * a altura escolhida: tabelas e barras densas de outras telas não crescem sem querer.
 */
const coarseSize = {
  default: "pointer-coarse:h-11",
  sm: "pointer-coarse:h-10",
  lg: "pointer-coarse:h-11",
  icon: "pointer-coarse:size-11",
} as const

const explicitHeight = /(^|\s)!?(h|size|min-h)-/

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    const coarse = className && explicitHeight.test(className) ? undefined : coarseSize[size ?? "default"]
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), coarse, className)}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
