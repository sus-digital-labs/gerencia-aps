import * as React from "react";

import { cn } from "@/lib/utils";

type TableProps = React.HTMLAttributes<HTMLTableElement> & {
  /** Nome da área de rolagem lido pelo leitor de tela quando a tabela é mais larga que a tela. */
  scrollLabel?: string;
};

/** Esmaecimento na borda direita enquanto há colunas escondidas: a pista visível de que a tabela rola para o lado. */
const MORE_TO_THE_RIGHT =
  "linear-gradient(to right, var(--foreground) calc(100% - 32px), transparent)";

/**
 * Tabelas largas rolam dentro do próprio contêiner (DESIGN). Quando há colunas fora da tela, o contêiner vira uma
 * região nomeada que recebe foco (setas do teclado rolam também no Safari) e mostra o esmaecimento à direita.
 * Algarismos tabulares em toda célula (The Tabular Numbers Rule).
 */
const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, scrollLabel, ...props }, ref) => {
    const scrollRef = React.useRef<HTMLDivElement>(null);
    const [overflow, setOverflow] = React.useState<{
      wide: boolean;
      moreRight: boolean;
    }>({ wide: false, moreRight: false });

    React.useEffect(() => {
      const box = scrollRef.current;
      if (!box) return;
      const measure = () => {
        const wide = box.scrollWidth - box.clientWidth > 1;
        const moreRight =
          wide && box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
        setOverflow(current =>
          current.wide === wide && current.moreRight === moreRight
            ? current
            : { wide, moreRight }
        );
      };
      measure();
      box.addEventListener("scroll", measure, { passive: true });
      const observer =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(measure);
      observer?.observe(box);
      const table = box.firstElementChild;
      if (table) observer?.observe(table);
      return () => {
        box.removeEventListener("scroll", measure);
        observer?.disconnect();
      };
    }, []);

    return (
      <div
        ref={scrollRef}
        className="relative w-full overflow-auto rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        role={overflow.wide ? "region" : undefined}
        aria-label={
          overflow.wide
            ? (scrollLabel ?? "Tabela com rolagem horizontal")
            : undefined
        }
        tabIndex={overflow.wide ? 0 : undefined}
        style={
          overflow.moreRight
            ? {
                maskImage: MORE_TO_THE_RIGHT,
                WebkitMaskImage: MORE_TO_THE_RIGHT,
              }
            : undefined
        }
      >
        <table
          ref={ref}
          className={cn(
            "w-full caption-bottom text-sm tabular-nums",
            className
          )}
          {...props}
        />
      </div>
    );
  }
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
      className
    )}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
      className
    )}
    {...props}
  />
));
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-10 px-2 text-left align-middle font-medium text-muted-foreground data-[numeric]:text-right [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "p-2 align-middle data-[numeric]:text-right [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", className)}
    {...props}
  />
));
TableCaption.displayName = "TableCaption";

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
