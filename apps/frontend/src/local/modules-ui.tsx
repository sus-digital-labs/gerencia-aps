import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, ChevronRight, Clock3, Info, RefreshCw, SlidersHorizontal, TriangleAlert, XCircle,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatPecNumber, pecJson, pecStatus, usePecScope } from "./pec";
import { SectionSkeleton } from "@/components/loading/skeletons";

type Scope = ReturnType<typeof usePecScope>;
type Theme = "territory" | "microareas" | "smart-remapping" | "quality" | "vigilance" | "cardiovascular" | "women" | "ranking" | "system";

/** Alvo de toque de 44px em telas de toque, mantendo 32–36px com mouse (DESIGN: celular de entrada em campo). */
export const touchTarget = "pointer-coarse:h-11 pointer-coarse:px-4";
export const touchIcon = "pointer-coarse:size-11";
/**
 * Coluna-chave presa à esquerda abaixo de md: a tabela rola de lado e o nome (com a ação da linha) continua visível.
 * O fio à direita é uma sombra interna de 1px, não uma barra de cor.
 */
export const pinnedCell = "max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-card max-md:shadow-[inset_-1px_0_0_var(--color-border)]";

const competenceMonths = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const competenceMonthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Competência no formato curto do SUS ("out/2025"), sem quebrar no hífen no celular. */
export function formatCompetence(month: string | null | undefined) {
  const match = month ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month) : null;
  return match ? `${competenceMonths[Number(match[2]) - 1]}/${match[1]}` : month ?? "";
}

/**
 * Cabeçalho único dos módulos: superfície plana com a faixa SB360 no topo, ícone no azul institucional
 * e título em Open Sans 700. O tema não muda cor: situação (verde, amarelo, vermelho) fica para os dados.
 */
export function ModuleHeader({ title, description, icon: Icon, breadcrumb }: {
  title: string; description?: ReactNode; icon: LucideIcon;
  /** Grupo do menu lateral onde a tela está, para dizer "onde estou" sem um segundo menu. */
  breadcrumb?: { label: string; to: string };
}) {
  return (
    <header className="border-b bg-card text-card-foreground">
      <div className="sb360-ribbon h-1 w-full" aria-hidden="true" />
      <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-5 sm:px-6 md:gap-4 md:py-6 lg:px-8">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          {breadcrumb && (
            <nav aria-label="Trilha de navegação" className="mb-1 text-sm">
              <ol className="flex flex-wrap items-center gap-1 text-muted-foreground">
                <li>
                  <Link className="font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    to={breadcrumb.to}>{breadcrumb.label}</Link>
                </li>
                <li aria-hidden="true"><ChevronRight className="size-3.5" /></li>
                <li aria-current="page" className="text-foreground">{title}</li>
              </ol>
            </nav>
          )}
          <h1 className="text-balance text-2xl font-bold leading-tight tracking-[-0.01em] text-foreground md:text-3xl">{title}</h1>
          {description && <p className="mt-1 max-w-[75ch] text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
    </header>
  );
}

export function ModuleFrame({ title, description, icon, breadcrumb, children }: {
  title: string; description?: string; icon: LucideIcon;
  /** Mantido para os módulos que já o informam; a identidade é a mesma em todos. */
  theme?: Theme;
  breadcrumb?: { label: string; to: string };
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen min-w-0 bg-background">
      <ModuleHeader title={title} description={description} icon={icon} breadcrumb={breadcrumb} />
      <div className="mx-auto min-w-0 max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 md:py-6 lg:px-8">{children}</div>
    </div>
  );
}

export function ModuleScopeFilters({ scope, current }: { scope: Scope; current?: boolean }) {
  return (
    <GlobalFilters filters={scope.filters} onFilterChange={scope.update} onReset={scope.reset}
      units={scope.units} teams={scope.unitTeams.map(team => ({ id: team.ine, name: team.name }))}
      pecScope maxCompetence={scope.currentMonth} hidePeriod={current} />
  );
}

/* ---------- Situação: cor sempre com ícone e palavra (DESIGN: The Status Needs Words Rule) ---------- */

const toneStyles = {
  ok: "border-status-ok/40 bg-status-ok/15 text-status-ok-text",
  warn: "border-status-warn/60 bg-status-warn/20 text-status-warn-text",
  danger: "border-status-danger/35 bg-status-danger/10 text-destructive-text",
  attention: "border-status-warn/60 bg-status-warn/20 text-status-warn-text",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;
export type Tone = keyof typeof toneStyles;
const toneIcons: Record<Tone, LucideIcon | null> = {
  ok: CheckCircle2, warn: Clock3, danger: XCircle, attention: AlertTriangle, neutral: null,
};
/** Texto de situação para um número ou ícone isolado (sem pílula). */
export const toneText: Record<Tone, string> = {
  ok: "text-status-ok-text", warn: "text-status-warn-text", danger: "text-destructive-text",
  attention: "text-status-warn-text", neutral: "text-muted-foreground",
};

/** Pílula de situação: o ícone vem do tom (atendido, atenção, pendente, inconsistência); neutro fica sem ícone. */
export function StatusPill({ tone, icon, children, className }: {
  tone: Tone; icon?: LucideIcon | null; children: ReactNode; className?: string;
}) {
  const Icon = icon === undefined ? toneIcons[tone] : icon;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${toneStyles[tone]} ${className ?? ""}`}>
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

type PecStatusKey = keyof typeof pecStatus;
const pecTones: Record<PecStatusKey, { tone: Tone; icon: LucideIcon | null }> = {
  READY: { tone: "ok", icon: CheckCircle2 },
  NO_DATA: { tone: "neutral", icon: Info },
  API_UNAVAILABLE: { tone: "danger", icon: XCircle },
  MISSING_REQUIRED_CRITERIA: { tone: "attention", icon: AlertTriangle },
  BLOCKED_BY_DATA_CONTRACT: { tone: "warn", icon: Clock3 },
};
/** Situação de um indicador ou prática do PEC com o mesmo tom e ícone em todas as telas. */
export function PecStatusPill({ status }: { status: PecStatusKey }) {
  const { tone, icon } = pecTones[status];
  return <StatusPill tone={tone} icon={icon}>{pecStatus[status]}</StatusPill>;
}

/* ---------- Erro por bloco (DESIGN: The Nothing Blocks Rule) ---------- */

/**
 * Falha de um bloco: diz qual bloco, a causa recebida, o recorte e quando funcionou pela última vez,
 * com a nova tentativa. O resto da tela continua visível.
 */
export function ErrorBlock({ title, error, onRetry, retrying, scope, updatedAt, children }: {
  title: string; error: Error | string; onRetry?: () => void; retrying?: boolean;
  scope?: string; updatedAt?: number; children?: ReactNode;
}) {
  const message = typeof error === "string" ? error : error.message;
  return (
    <div role="alert" className="flex min-w-0 flex-col gap-3 rounded-lg border border-status-danger/35 bg-card p-4 text-sm text-card-foreground sm:flex-row sm:items-start">
      <AlertTriangle className="size-5 shrink-0 text-destructive-text sm:mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold text-destructive-text">{title}</p>
        <p className="break-words">{message}</p>
        {scope && <p className="text-muted-foreground">Recorte: {scope}</p>}
        {updatedAt ? <p className="text-muted-foreground">
          Última consulta bem-sucedida: {new Date(updatedAt).toLocaleString("pt-BR", { timeZone: "America/Bahia", dateStyle: "short", timeStyle: "short" })}
        </p> : null}
      </div>
      {(onRetry || children) && <div className="flex flex-wrap gap-2">
        {onRetry && <Button type="button" variant="outline" size="sm" className={touchTarget} disabled={retrying} onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" />Tentar novamente
        </Button>}
        {children}
      </div>}
    </div>
  );
}

type QueryState = { isPending: boolean; error: Error | null; refetch: () => Promise<unknown>; dataUpdatedAt?: number; isFetching?: boolean };

export function scopeLabel(scope: Scope, period = true) {
  if (!scope.team) return undefined;
  return [scope.team.unitName, scope.team.name, period && scope.month ? `competência ${formatCompetence(scope.month)}` : ""].filter(Boolean).join(" · ");
}

export function ModuleQueryState({ scope, query, title = "Não foi possível consultar o PEC local", period = true }: {
  scope?: Scope; query: QueryState; title?: string; period?: boolean;
}) {
  const directoryFailed = Boolean(scope?.directory.error);
  const failing: QueryState = directoryFailed && scope ? scope.directory : query;
  if (failing.error) {
    return (
      <ErrorBlock title={directoryFailed ? "Não foi possível carregar unidades e equipes do PEC" : title}
        error={failing.error} retrying={failing.isFetching} onRetry={() => void failing.refetch()}
        scope={!directoryFailed && scope ? scopeLabel(scope, period) : undefined} updatedAt={failing.dataUpdatedAt} />
    );
  }
  if (scope?.directory.isPending) return <SectionSkeleton label="Carregando equipes do PEC…" />;
  if (scope && !scope.team) return <p role="status" className="text-sm text-muted-foreground">Nenhuma equipe ativa no PEC.</p>;
  if (query.isPending) return <SectionSkeleton lines={6} label="Consultando o PEC local…" />;
  return null;
}

export function useScopedModule<T>(resource: string, scope: Scope, period = true) {
  const { team, month } = scope;
  return useQuery({
    queryKey: ["pec-module", resource, team?.cnes, team?.ine, period ? month : undefined],
    enabled: Boolean(team && (!period || month)),
    queryFn: ({ signal }) => {
      if (!team) throw new Error("Selecione uma equipe do PEC.");
      const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine });
      if (period) params.set("month", month);
      return pecJson<T>(resource, params, signal);
    },
    staleTime: 60_000,
    retry: false,
  });
}

/* ---------- Números ---------- */

const statColumns = ["lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"];
/**
 * Grade de totais com o número de colunas do total de itens: sem lacuna no desktop e, no celular,
 * o último item ímpar ocupa a linha inteira em vez de ficar órfão.
 */
export function statGrid(count: number) {
  return `grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1 ${statColumns[Math.min(4, Math.max(1, count)) - 1]}`;
}

export type StatItem = { label: string; value: number | string; detail?: string; tone?: Tone; to?: string };

/**
 * Totais do módulo. `inset` é a forma usada dentro de um painel: sem borda própria, para não aninhar cartões.
 * `to` abre a lista correspondente ao número (o dado leva à ação).
 */
export function ModuleStats({ items, inset = false }: { items: StatItem[]; inset?: boolean }) {
  const tile = inset ? "rounded-md bg-muted/50 p-3" : "rounded-lg border bg-card p-4 text-card-foreground";
  return (
    <dl className={statGrid(items.length)}>
      {items.map(({ label, value, detail, tone, to }) => {
        const Icon = tone ? toneIcons[tone] : null;
        // Com `to`, o link "Abrir lista" se estende pelo bloco inteiro (área de toque) sem quebrar a estrutura dt/dd.
        const linked = to ? "relative transition-colors hover:border-primary/40 hover:bg-accent/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring motion-reduce:transition-none" : "";
        return (
          <div key={label} className={`min-w-0 ${tile} ${linked}`}>
            <dt className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              {Icon && <Icon className={`size-4 shrink-0 ${toneText[tone!]}`} aria-hidden="true" />}{label}
            </dt>
            <dd className="mt-1 break-words text-xl font-bold tabular-nums text-foreground md:text-2xl">
              {typeof value === "number" ? formatPecNumber.format(value) : value}
            </dd>
            {detail && <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>}
            {to && <dd className="mt-1">
              <Link to={to} className="inline-flex items-center gap-1 text-xs font-medium text-primary after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none">
                Abrir lista<span className="sr-only">: {label}</span><ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            </dd>}
          </div>
        );
      })}
    </dl>
  );
}

export function ModulePanel({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card className="min-w-0 shadow-none">
      <CardHeader>
        <h2 className="text-lg font-semibold leading-snug text-foreground">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

/**
 * Aviso do módulo. `warning` é só para ressalva real dos dados (amarelo com ícone e a palavra "Atenção");
 * `info` é nota de método ou de escopo, em tom neutro.
 */
export function ModuleNotice({ children, tone = "warning" }: { children: ReactNode; tone?: "info" | "warning" }) {
  if (tone === "info") {
    return (
      <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="min-w-0">{children}</span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 rounded-lg border border-status-warn/60 bg-status-warn/15 p-3 text-sm text-foreground">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-warn-text" aria-hidden="true" />
      <span className="min-w-0"><span className="font-semibold text-status-warn-text">Atenção:</span> {children}</span>
    </p>
  );
}

/** Uma nota de rodapé por tela com o que esta fonte não cobre, em vez de painéis que só dizem "indisponível". */
export function ModuleSourceLimits({ items }: { items: { title: string; text: ReactNode }[] }) {
  const id = useId();
  return (
    <aside aria-labelledby={id} className="rounded-lg border bg-muted/40 p-4 text-sm">
      <h2 id={id} className="flex items-center gap-2 font-semibold text-foreground">
        <Info className="size-4 text-muted-foreground" aria-hidden="true" />Limites desta fonte
      </h2>
      <ul className="mt-2 max-w-[75ch] space-y-2 text-muted-foreground">
        {items.map(item => <li key={item.title}><span className="font-medium text-foreground">{item.title}.</span> {item.text}</li>)}
      </ul>
    </aside>
  );
}

/* ---------- Tabelas largas ---------- */

/** Aviso visível, só no celular, de que a tabela rola de lado dentro do próprio contêiner. */
export function ScrollHint() {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
      <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />Deslize a tabela para o lado para ver as outras colunas.
    </p>
  );
}

/**
 * Contêiner de rolagem horizontal de uma tabela larga: só ele rola (a página não), recebe foco pelo teclado
 * e define a largura visível (`cqw`) usada pelos detalhes abertos dentro da tabela.
 */
export function TableScroll({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <ScrollHint />
      <div role="region" aria-label={label} tabIndex={0}
        className={`@container min-w-0 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ""}`}>
        {children}
      </div>
    </div>
  );
}

/** Filtros secundários: no celular ficam atrás de "Mais filtros"; a partir de md aparecem direto na grade. */
export function MoreFilters({ active, children }: { active: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <>
    <Button type="button" variant="outline" className={`md:hidden ${touchTarget}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <SlidersHorizontal className="size-4" aria-hidden="true" />{open ? "Menos filtros" : `Mais filtros${active ? ` (${active} ${active > 1 ? "ativos" : "ativo"})` : ""}`}
    </Button>
    <div id={id} className={open ? "contents" : "hidden md:contents"}>{children}</div>
  </>;
}

/* ---------- Competência ---------- */

const selectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60";

/** Competência em mês e ano por extenso (pt-BR), igual aos filtros globais, sem o seletor nativo do navegador. */
export function CompetenceSelect({ value, min, max, onChange, label = "Competência", disabled }: {
  value: string; min: string; max: string; onChange: (value: string) => void; label?: string; disabled?: boolean;
}) {
  const id = useId();
  const [year = "", month = ""] = value.split("-");
  const firstYear = Number(min.slice(0, 4));
  const lastYear = Number(max.slice(0, 4));
  const years = Number.isFinite(firstYear) && Number.isFinite(lastYear) && lastYear >= firstYear
    ? Array.from({ length: lastYear - firstYear + 1 }, (_, index) => String(lastYear - index)) : [year];
  const inRange = (candidate: string) => candidate >= min && candidate <= max;
  const months = competenceMonthNames.map((name, index) => ({ name, code: String(index + 1).padStart(2, "0") }))
    .filter(item => inRange(`${year}-${item.code}`));
  function pickYear(next: string) {
    const same = `${next}-${month}`;
    if (inRange(same)) return onChange(same);
    onChange(same < min ? min : max);
  }
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span id={id} className="font-medium">{label}</span>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(5.5rem,auto)] gap-2">
        <select aria-label={`${label}: mês`} className={selectClass} value={month} disabled={disabled}
          onChange={event => onChange(`${year}-${event.target.value}`)}>
          {months.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
        <select aria-label={`${label}: ano`} className={selectClass} value={year} disabled={disabled}
          onChange={event => pickYear(event.target.value)}>
          {years.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
    </div>
  );
}

export function areaLabel(area: string) {
  if (area === "sem") return "Sem microárea";
  if (area === "fora") return "Fora de área";
  if (area === "conflito") return "Vínculo divergente";
  return `Microárea ${area}`;
}

export function shortDate(date: string | null) {
  return date ? date.split("-").reverse().join("/") : "Sem data";
}
