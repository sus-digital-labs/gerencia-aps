import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Esqueletos do Saúde Brasil 360 (DESIGN.md, "The Nothing Blocks Rule"): cada bloco reserva a geometria final enquanto
 * espera, sem tomar a tela inteira. A pulsação respeita o movimento reduzido e o rótulo é lido pelo leitor de tela.
 */
/** Osso solto, para quem precisa reservar a geometria de um elemento pequeno (selo, botão) fora de um bloco. */
export function Bone({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("rounded-md bg-muted motion-safe:animate-pulse", className)}
    />
  );
}

function Busy({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={className}
      data-part="skeleton"
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Cartão de indicador ou de contador: título, número e uma linha de apoio. */
export function CardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("rounded-xl border border-border bg-card p-4", className)}
    >
      <Bone className="h-3 w-2/5" />
      <Bone className="mt-3 h-7 w-1/3" />
      <Bone className="mt-3 h-2 w-full" />
      <Bone className="mt-2 h-2 w-4/5" />
    </div>
  );
}

export function CardGridSkeleton({
  count = 6,
  label = "Carregando indicadores…",
  className,
}: {
  count?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-3", className)}
    >
      {Array.from({ length: count }, (_, index) => (
        <CardSkeleton key={index} />
      ))}
    </Busy>
  );
}

/** Linha de contadores do topo das telas (quatro no desktop, dois no celular). */
export function StatsRowSkeleton({
  count = 4,
  label = "Carregando os totais…",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <Busy label={label} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="rounded-xl border border-border bg-card p-3"
        >
          <Bone className="h-3 w-1/2" />
          <Bone className="mt-2 h-6 w-1/3" />
        </div>
      ))}
    </Busy>
  );
}

/** Tabela: cabeçalho e linhas com a mesma quantidade de colunas da tabela real. */
export function TableSkeleton({
  rows = 8,
  columns = 5,
  label = "Carregando a lista…",
  className,
}: {
  rows?: number;
  columns?: number;
  label?: string;
  className?: string;
}) {
  const widths = ["w-3/4", "w-1/2", "w-2/3", "w-1/3", "w-5/6", "w-2/5"];
  return (
    <Busy
      label={label}
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card",
        className
      )}
    >
      <div
        className="grid gap-3 border-b border-border bg-muted/60 px-4 py-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }, (_, column) => (
          <Bone key={column} className="h-3 w-2/3" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="grid gap-3 border-b border-border px-4 py-3 last:border-b-0"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, column) => (
            <Bone
              key={column}
              className={cn("h-3", widths[(row + column) % widths.length])}
            />
          ))}
        </div>
      ))}
    </Busy>
  );
}

/** Bloco de seção com título e linhas de conteúdo (painéis, gráficos, listas curtas). */
export function SectionSkeleton({
  lines = 4,
  label = "Carregando…",
  className,
}: {
  lines?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn("rounded-xl border border-border bg-card p-4", className)}
    >
      <Bone className="h-4 w-1/3" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }, (_, index) => (
          <Bone
            key={index}
            className={cn("h-3", index % 2 ? "w-4/5" : "w-full")}
          />
        ))}
      </div>
    </Busy>
  );
}

/** Tela enquanto o código da rota ou o acesso carrega: cabeçalho, filtros e cartões, dentro do app já montado. */
export function PageSkeleton({
  label = "Abrindo a tela…",
}: {
  label?: string;
}) {
  return (
    <Busy label={label} className="space-y-6 p-4 sm:p-6">
      <div className="space-y-2">
        <Bone className="h-7 w-64 max-w-full" />
        <Bone className="h-3 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Bone key={index} className="h-9 w-full" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <CardSkeleton key={index} />
        ))}
      </div>
    </Busy>
  );
}

/** Avatar: círculo com a mesma medida do componente final (32px no desktop, 24px no celular). */
export function AvatarSkeleton({
  size = "size-9",
  className,
}: {
  size?: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-full bg-muted motion-safe:animate-pulse shrink-0",
        size,
        className
      )}
    />
  );
}

/** Título de seção ou cartão: uma linha curta, alinhada à esquerda. */
export function HeadingSkeleton({ className }: { className?: string }) {
  return <Bone className={cn("h-6 w-1/3", className)} />;
}

/** Indicador ou chip de situação: pequeno osso arredondado, largura variável. */
export function IndicatorSkeleton({ className }: { className?: string }) {
  return <Bone className={cn("rounded-full h-2 w-16", className)} />;
}

/** Gráfico: bloco com título e uma área proporcional (ex.: 4:3) que reserva o espaço do Recharts/Leaflet. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <Busy
      label="Carregando o gráfico…"
      className={cn(
        "rounded-xl border border-border bg-card p-4 aspect-video",
        className
      )}
    >
      <Bone className="h-3 w-1/2 mb-3" />
      <div className="h-1/2 bg-muted motion-safe:animate-pulse rounded-lg" />
    </Busy>
  );
}

/** Calendário: grade de dias com cabeçalho de semana. */
export function CalendarSkeleton({ className }: { className?: string }) {
  return (
    <Busy
      label="Carregando o calendário…"
      className={cn(
        "rounded-xl border border-border bg-card p-4 grid gap-2",
        className
      )}
    >
      <Bone className="h-3 w-1/4" />
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 7 }, () => (
          <Bone className="h-3 w-full" />
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 42 }, () => (
          <Bone className="h-8 rounded-md" />
        ))}
      </div>
    </Busy>
  );
}

/** Imagem: retângulo com a mesma proporção do componente final. */
export function ImageSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-lg bg-muted motion-safe:animate-pulse aspect-video",
        className
      )}
    />
  );
}

/** Formulário: rótulo, campo e linha de ajuda, com mesma largura do formulário real. */
export function FormSkeleton({
  fields = 3,
  label = "Carregando o formulário…",
  className,
}: {
  fields?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn(
        "rounded-xl border border-border bg-card p-4 space-y-3",
        className
      )}
    >
      <Bone className="h-4 w-1/3" />
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Bone className="h-3 w-1/2" />
          <Bone className="h-10 w-full rounded-md" />
        </div>
      ))}
    </Busy>
  );
}

/** Conteúdo hierárquico (árvore, menu de níveis, breadcrumbs aninhados): linhas com recuo crescente. */
export function HierarchicalSkeleton({
  items = 5,
  label = "Carregando a estrutura…",
  className,
}: {
  items?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn(
        "rounded-xl border border-border bg-card p-4 space-y-2",
        className
      )}
    >
      {Array.from({ length: items }, (_, i) => (
        <div key={i} className="flex gap-2">
          <Bone className="size-3 shrink-0" />
          <Bone className={cn("h-3", i % 2 === 0 ? "w-3/4" : "w-full")} />
        </div>
      ))}
    </Busy>
  );
}

/** Painel genérico com título e conteúdo abstrato. */
export function PanelSkeleton({
  lines = 3,
  label = "Carregando o painel…",
  className,
}: {
  lines?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn("rounded-xl border border-border bg-card p-4", className)}
    >
      <Bone className="h-4 w-1/3 mb-3" />
      {Array.from({ length: lines }, (_, i) => (
        <Bone
          key={i}
          className={cn("h-3 block", i % 2 === 0 ? "w-full" : "w-4/5")}
        />
      ))}
    </Busy>
  );
}

/** Lista de itens (linhas com avatar, título e subtítulo). */
export function ListSkeleton({
  items = 5,
  label = "Carregando a lista…",
  className,
}: {
  items?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn(
        "rounded-xl border border-border bg-card p-3 space-y-2",
        className
      )}
    >
      {Array.from({ length: items }, (_, i) => (
        <div key={i} className="flex gap-3">
          <AvatarSkeleton size="size-8" />
          <div className="space-y-1">
            <Bone className="h-3 w-1/2" />
            <Bone className="h-2 w-3/4" />
          </div>
        </div>
      ))}
    </Busy>
  );
}

/** Conteúdo personalizado: recebe os próprios ossos do chamador dentro de um bloco ocupado acessível. */
export function CustomSkeleton({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Busy
      label={label}
      className={cn("rounded-xl border border-border bg-card p-4", className)}
    >
      {children}
    </Busy>
  );
}
