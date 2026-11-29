import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronsRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sinal de rolagem para tabelas largas: a tabela rola de lado dentro do próprio contêiner (ui/table) e, enquanto
 * houver colunas escondidas à direita, aparece um esmaecido na borda e a dica "Deslize para ver mais colunas".
 */
export function ScrollCue({ children, className, hint = "Deslize para ver mais colunas", fade = true }: {
  children: ReactNode; className?: string; hint?: string | null;
  /** Desligue quando a última coluna é fixa (ação da linha): o esmaecido cobriria o botão. */
  fade?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const scroller = root.current?.querySelector("table")?.parentElement;
    if (!scroller) return;
    const update = () => setMore(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(scroller);
    const table = scroller.querySelector("table");
    if (table) observer?.observe(table);
    return () => { scroller.removeEventListener("scroll", update); observer?.disconnect(); };
  });
  return (
    <div className={cn("space-y-1", className)}>
      <div ref={root} className="relative">
        {children}
        {more && fade && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-xl bg-gradient-to-l from-card to-transparent" />}
      </div>
      {more && hint && <p className="flex items-center gap-1 px-1 text-xs text-muted-foreground">
        <ChevronsRight className="size-3.5 shrink-0" aria-hidden="true" />{hint}
      </p>}
    </div>
  );
}
