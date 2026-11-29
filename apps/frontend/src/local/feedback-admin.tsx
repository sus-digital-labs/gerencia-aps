import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  CheckCircle2, CheckSquare, ChevronDown, ChevronsDownUp, ChevronsUpDown, Clock, Download, Inbox, Lock, Minus, Plus, RotateCcw, Save, Shield,
  ShieldCheck, ShieldX, Users,
} from "lucide-react";
import { ALL_RBAC_PERMISSION_KEYS, DEFAULT_RBAC_MATRIX, type RbacProfileId } from "@shared/rbac";
import { csvCell } from "@shared/local-csv";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableSkeleton } from "@/components/loading/skeletons";
import { cn } from "@/lib/utils";
import { formatPecNumber, pecJson } from "./pec";
import { LocalUsers } from "./users";
import { AdminFrame, InlineAlert, RetryButton } from "./pending-approvals";
import type { loadFeedbackAudit, loadFeedbackPermissions, loadFeedbackSync } from "../../../backend/local/feedback-admin";
import type { loadRbacPolicy } from "../../../backend/local/rbac";
import type { listLocalUsers } from "../../../backend/local/users";

const titles = {
  audit: "Últimas visualizações",
  permissions: "Gerenciar permissões",
  sync: "Última sincronização",
  users: "Gerenciar usuários",
};
const subtitles: Record<keyof typeof titles, string> = {
  audit: "Trilha de acesso: quem abriu dados nominais ou fez operações administrativas, e se o acesso foi permitido",
  permissions: "Escolha as telas que cada perfil de acesso vê. As mudanças valem na hora para as sessões abertas",
  sync: "Sessões de sincronização registradas na instalação do PEC",
  users: "Contas, perfis de acesso e situação dos profissionais",
};
type View = keyof typeof titles;
/** Campo nativo com o mesmo foco visível dos campos de texto e 16px no celular (sem zoom no iOS). */
const control = "h-9 w-full rounded-md border border-input bg-background px-2.5 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm";
const linkCls = "inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4 pointer-coarse:min-h-11";
/** Mesmo conjunto de permissões, sem depender da ordem. */
function sameKeys(a: readonly string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  return a.every(key => set.has(key));
}
const time = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bahia" });
const dayKey = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Bahia" });
function formatAt(at: string) {
  return Number.isFinite(Date.parse(at)) ? time.format(new Date(at)) : "—";
}

type ReadState = { isPending: boolean; isFetching: boolean; error: Error | null; refetch: () => unknown };

/** Carregando, falha com nova tentativa, ou vazio com o próximo passo. */
function Pending({ query, count, filtered = false, onClear }: { query: ReadState; count: number; filtered?: boolean; onClear?: () => void }) {
  if (query.isPending) return <TableSkeleton rows={5} label="Consultando…" />;
  if (query.error) {
    return (
      <InlineAlert tone="error" action={<RetryButton busy={query.isFetching} onRetry={() => void query.refetch()} />}>
        Não foi possível consultar estes registros. {query.error.message}
      </InlineAlert>
    );
  }
  if (count > 0) return null;
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
      <Inbox className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p className="flex-1 text-sm text-foreground">
        {filtered ? "Nenhum registro corresponde aos filtros escolhidos." : "Nenhum registro disponível no recorte."}
      </p>
      {filtered && onClear && (
        <Button type="button" variant="outline" size="sm" onClick={onClear} className="h-9 text-sm pointer-coarse:h-11">Limpar filtros</Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Trilha de acesso ---------------------------------------------------------------- */

type AuditRow = Awaited<ReturnType<typeof loadFeedbackAudit>>[number];
type AuditGroup = { row: AuditRow; count: number; oldest: string };

/** Consultas da tela Feedback, pelo identificador que o servidor grava em /local/feedback/<id>. */
const feedbackScreens: Record<string, string> = {
  atendimentos: "Relatório de atendimentos", agenda: "Agendamentos", "atendimentos-pessoa": "Atendimentos pessoa",
  condicoes: "Condições de saúde", "cadastro-individual": "Cadastro individual", estabelecimentos: "Estabelecimentos, equipes e serviços",
  "microareas-distritos": "Microáreas e distritos", lotacoes: "Profissionais e lotações", escolas: "Escolas", pse: "PSE",
  "envio-app": "Envio do app ACS", procedimentos: "Procedimentos", tria: "TRIA", aedes: "Aedes aegypti", cardiovascular: "Risco cardiovascular",
  "dose-imunizante": "Dose imunizante", "campanha-gripe": "Campanha gripe", "pbf-criancas-mulheres": "Bolsa Família: crianças e mulheres",
  "pbf-gestantes": "Bolsa Família: gestantes",
};
/** Caminhos auditados pelo servidor, com o nome da tela ou da operação que a equipe reconhece. */
const auditScreens: Record<string, string> = {
  "/local/roster": "Lista nominal do indicador",
  "/local/contributions": "Lista nominal do indicador",
  "/local/contributions/detail": "Detalhe do cidadão no indicador",
  "/local/quality-list": "Qualidade de Dados: lista nominal",
  "/local/territory": "Território",
  "/local/womens-health": "Saúde da Mulher",
  "/local/vigilance": "Vigilância",
  "/local/acs/timeline": "Gestão ACS: histórico de visitas",
  "/local/acs/tasks": "Gestão ACS: tarefas",
  "/local/auth/password": "Troca de senha",
  "/local/rbac/update": "Gerenciar permissões: perfil salvo",
  "/local/rbac/reset": "Gerenciar permissões: padrão restaurado",
  "/local/users/create": "Gerenciar usuários: conta cadastrada",
  "/local/users/update": "Gerenciar usuários: conta alterada",
  "/local/users/delete": "Gerenciar usuários: conta excluída",
  "/local/users/approve": "Aprovar cadastros: conta ativada",
  "/local/users/reject": "Aprovar cadastros: solicitação recusada",
  "/local/workspaces/visits": "Cidadãos visitados",
  "/local/workspaces/visits/detail": "Cidadãos visitados: detalhe",
  "/local/workspaces/families": "Famílias visitadas",
  "/local/workspaces/follow-up": "Acompanhamento",
  "/local/workspaces/follow-up/score": "Acompanhamento: pontuação",
  "/local/workspaces/follow-up/detail": "Acompanhamento: detalhe do cidadão",
  "/local/workspaces/follow-up/xlsx": "Acompanhamento: exportação XLSX",
};
/** Nome da tela para o caminho gravado; o caminho técnico fica só na dica (title). */
function screenLabel(resource: string) {
  const known = auditScreens[resource];
  if (known) return known;
  if (resource.startsWith("/local/feedback/")) {
    const id = resource.slice("/local/feedback/".length);
    return `Feedback: ${feedbackScreens[id] ?? id}`;
  }
  if (resource.startsWith("/local/reports/")) return "Relatórios";
  if (resource.startsWith("/local/acs/")) return "Gestão ACS";
  if (resource.startsWith("/local/workspaces/")) return "Vínculos e acompanhamento";
  if (resource.startsWith("/local/users")) return "Gerenciar usuários";
  if (resource.startsWith("/local/rbac")) return "Gerenciar permissões";
  return "Outra consulta do sistema";
}

function ResultChip({ result }: { result: string }) {
  return result === "Permitido"
    ? <Badge variant="outline" className="text-muted-foreground"><ShieldCheck aria-hidden="true" />Permitido</Badge>
    : <Badge variant="danger"><ShieldX aria-hidden="true" />{result}</Badge>;
}

function RepeatCount({ group }: { group: AuditGroup }) {
  if (group.count < 2) return null;
  return (
    <Badge variant="secondary" className="tabular-nums" title={`${group.count} registros seguidos iguais, de ${formatAt(group.oldest)} a ${formatAt(group.row.at)}`}>
      <span aria-hidden="true">×{group.count}</span>
      <span className="sr-only">{group.count} registros seguidos iguais, desde {formatAt(group.oldest)}</span>
    </Badge>
  );
}

function downloadAuditCsv(rows: readonly AuditRow[]) {
  const header = ["Data e hora", "Usuário", "Tela ou operação", "Caminho registrado", "CNES", "Resultado"];
  const body = rows.map(row => [formatAt(row.at), row.actor, screenLabel(row.resource), row.resource, row.cnes ?? "", row.result]);
  const csv = `﻿${[header, ...body].map(line => line.map(csvCell).join(";")).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `trilha-de-acesso-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ReadAudit() {
  const [resource, setResource] = useState("");
  const [person, setPerson] = useState("");
  const [period, setPeriod] = useState<"all" | "today" | "7d" | "30d">("all");
  const [result, setResult] = useState<"all" | "denied" | "allowed">("all");
  const query = useQuery({
    queryKey: ["feedback-admin-audit"],
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof loadFeedbackAudit>>>("feedback-admin/audit", undefined, signal),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  const entries = useMemo(() => query.data ?? [], [query.data]);
  const resources = useMemo(() => [...new Set(entries.map(row => row.resource))]
    .map(path => ({ path, label: screenLabel(path) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR") || a.path.localeCompare(b.path)), [entries]);
  const people = useMemo(() => [...new Set(entries.map(row => row.actor))].sort((a, b) => a.localeCompare(b, "pt-BR")), [entries]);
  const filtered = Boolean(resource || person || period !== "all" || result !== "all");

  const rows = useMemo(() => {
    const now = Date.now();
    const today = dayKey.format(new Date(now));
    return entries.filter(row => {
      if (resource && row.resource !== resource) return false;
      if (person && row.actor !== person) return false;
      if (result === "denied" && row.result === "Permitido") return false;
      if (result === "allowed" && row.result !== "Permitido") return false;
      if (period === "all") return true;
      const at = Date.parse(row.at);
      if (!Number.isFinite(at)) return false;
      if (period === "today") return dayKey.format(new Date(at)) === today;
      return at >= now - (period === "7d" ? 7 : 30) * 86_400_000;
    });
  }, [entries, resource, person, period, result]);

  // Registros seguidos idênticos (mesma pessoa, tela, CNES e resultado) viram uma linha com a contagem.
  const groups = useMemo(() => rows.reduce<AuditGroup[]>((list, row) => {
    const last = list[list.length - 1];
    if (last && last.row.actor === row.actor && last.row.resource === row.resource && last.row.cnes === row.cnes && last.row.result === row.result) {
      last.count += 1;
      last.oldest = row.at;
    } else {
      list.push({ row, count: 1, oldest: row.at });
    }
    return list;
  }, []), [rows]);

  function clearFilters() {
    setResource("");
    setPerson("");
    setPeriod("all");
    setResult("all");
  }

  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1 text-sm font-medium text-foreground">Tela ou operação<select className={control} value={resource} onChange={e => setResource(e.target.value)}>
        <option value="">Todas</option>{resources.map(item => <option key={item.path} value={item.path}>{item.label}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm font-medium text-foreground">Usuário<select className={control} value={person} onChange={e => setPerson(e.target.value)}>
        <option value="">Todos</option>{people.map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm font-medium text-foreground">Período<select className={control} value={period} onChange={e => setPeriod(e.target.value as typeof period)}>
        <option value="all">Todo o registro</option><option value="today">Hoje</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option>
      </select></label>
      <label className="grid gap-1 text-sm font-medium text-foreground">Resultado<select className={control} value={result} onChange={e => setResult(e.target.value as typeof result)}>
        <option value="all">Todos</option><option value="denied">Só recusados</option><option value="allowed">Só permitidos</option>
      </select></label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        Registra quem abriu dados nominais e quem fez operações administrativas. Registros seguidos iguais aparecem numa linha só, com a contagem.
      </p>
      <Button type="button" variant="outline" disabled={!rows.length} onClick={() => downloadAuditCsv(rows)} className="pointer-coarse:h-11">
        <Download aria-hidden="true" /> Exportar CSV
      </Button>
    </div>
    <Pending query={query} count={rows.length} filtered={filtered} onClear={clearFilters} />
    {groups.length > 0 && <>
      {/* Celular: cada acesso empilhado, com o resultado sempre à vista. O recuo à direita deixa o botão da Deda livre. */}
      <ul className="space-y-2 max-md:pr-14 md:hidden" aria-label="Acessos auditados">
        {groups.map((group, index) => (
          <li key={index} className="space-y-1.5 rounded-xl border border-border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="tabular-nums text-muted-foreground">{formatAt(group.row.at)}</p>
              <div className="flex items-center gap-1.5"><RepeatCount group={group} /><ResultChip result={group.row.result} /></div>
            </div>
            <p className="break-words font-semibold text-foreground">{group.row.actor}</p>
            <p className="break-words text-foreground" title={group.row.resource}>{screenLabel(group.row.resource)}</p>
            <p className="text-xs text-muted-foreground">CNES <span className="tabular-nums">{group.row.cnes ?? "—"}</span></p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
        <Table aria-label="Acessos auditados"><TableHeader><TableRow className="bg-muted">
          {["Data e hora", "Resultado", "Usuário", "Tela ou operação", "CNES"].map(col => <TableHead key={col}>{col}</TableHead>)}
        </TableRow></TableHeader><TableBody>{groups.map((group, index) => <TableRow key={index}>
          <TableCell className="whitespace-nowrap tabular-nums">{formatAt(group.row.at)}</TableCell>
          <TableCell><div className="flex items-center gap-1.5"><ResultChip result={group.row.result} /><RepeatCount group={group} /></div></TableCell>
          <TableCell>{group.row.actor}</TableCell>
          <TableCell title={group.row.resource}>{screenLabel(group.row.resource)}</TableCell>
          <TableCell className="tabular-nums">{group.row.cnes ?? "—"}</TableCell>
        </TableRow>)}</TableBody></Table>
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        Mostrando {formatPecNumber.format(rows.length)} de {formatPecNumber.format(entries.length)} registros. A trilha guarda os 120 acessos mais recentes.
      </p>
    </>}
  </div>;
}

/* ---------------------------------------------------------------- Permissões por perfil ---------------------------------------------------------------- */

type Policy = Awaited<ReturnType<typeof loadRbacPolicy>>;
type Profile = Policy["profiles"][number];
type Category = Policy["categories"][number];
type Feedback = { tone: "error" | "success"; text: string };
type UsersList = Awaited<ReturnType<typeof listLocalUsers>>;

/** Sem estas duas, a administração poderia tirar de si mesma a gestão de usuários e de permissões. */
const LOCKED_KEYS: Partial<Record<string, readonly string[]>> = { admin_esus_pec: ["admin:users", "admin:permissions"] };
function lockedFor(profileId: string): readonly string[] {
  return LOCKED_KEYS[profileId] ?? [];
}
function withLocked(profileId: string, keys: Iterable<string>) {
  return [...new Set([...keys, ...lockedFor(profileId)])];
}
const keyLabels = new Map<string, string>();
function permissionLabel(categories: readonly Category[], key: string) {
  if (!keyLabels.size) for (const category of categories) for (const item of category.items) keyLabels.set(item.key, item.label);
  return keyLabels.get(key) ?? key;
}

type ProfilePermissionsProps = {
  profile: Profile;
  selected: readonly string[];
  saved: readonly string[];
  categories: readonly Category[];
  open: boolean;
  expandAll: boolean;
  busy: boolean;
  justSaved: boolean;
  feedback?: Feedback;
  onOpenChange: (profileId: string, open: boolean) => void;
  onToggleKey: (profileId: string, key: string) => void;
  onSetKeys: (profileId: string, keys: readonly string[], on: boolean) => void;
  onAskReset: (profileId: RbacProfileId) => void;
  onAskSave: (profileId: RbacProfileId) => void;
};

/**
 * Um perfil da matriz. Memoizado e com a grade montada só quando o perfil está aberto: marcar uma tela não
 * redesenha os outros 15 perfis.
 */
const ProfilePermissions = memo(function ProfilePermissions({
  profile, selected, saved, categories, open, expandAll, busy, justSaved, feedback, onOpenChange, onToggleKey, onSetKeys, onAskReset, onAskSave,
}: ProfilePermissionsProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const locked = lockedFor(profile.id);
  const effective = useMemo(() => withLocked(profile.id, selected), [profile.id, selected]);
  const selectedSet = useMemo(() => new Set(effective), [effective]);
  const dirty = !sameKeys(effective, saved);
  const allExpanded = categories.length > 0 && categories.every(category => expanded.has(category.id));

  function toggleCategory(id: string) {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <details
      open={open}
      onToggle={event => onOpenChange(profile.id, event.currentTarget.open)}
      className="group overflow-clip rounded-xl border border-border bg-card open:border-primary/45"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 bg-muted px-4 py-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          <h2 className="text-base font-semibold">{profile.label}</h2>
          <Badge variant="info" className="tabular-nums">{selectedSet.size} / {ALL_RBAC_PERMISSION_KEYS.length} permissões</Badge>
          {dirty && <Badge variant="warn"><Clock aria-hidden="true" />Não salvo</Badge>}
          {justSaved && !dirty && <Badge variant="ok"><CheckCircle2 aria-hidden="true" />Salvo</Badge>}
        </div>
        <span className="text-xs text-muted-foreground">{profile.description}</span>
      </summary>

      {open && (
        <div className="border-t border-border">
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="h-9 text-sm pointer-coarse:h-11" onClick={() => onSetKeys(profile.id, ALL_RBAC_PERMISSION_KEYS, true)}>
                <CheckSquare aria-hidden="true" /> Selecionar tudo
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-9 text-sm pointer-coarse:h-11" onClick={() => onSetKeys(profile.id, ALL_RBAC_PERMISSION_KEYS, false)}>
                Desmarcar tudo
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-9 text-sm pointer-coarse:h-11" disabled={busy} onClick={() => onAskReset(profile.id)}>
                <RotateCcw aria-hidden="true" /> Restaurar padrão
              </Button>
              {!expandAll && (
                <Button
                  type="button" size="sm" variant="ghost" className="h-9 text-sm pointer-coarse:h-11"
                  onClick={() => setExpanded(allExpanded ? new Set() : new Set(categories.map(category => category.id)))}
                >
                  {allExpanded ? <ChevronsDownUp aria-hidden="true" /> : <ChevronsUpDown aria-hidden="true" />} {allExpanded ? "Recolher categorias" : "Abrir todas as categorias"}
                </Button>
              )}
            </div>

            <div className="space-y-2">
              {categories.map(category => {
                const keys = category.items.map(item => item.key);
                const on = keys.filter(key => selectedSet.has(key)).length;
                const all = keys.length > 0 && on === keys.length;
                const isOpen = expandAll || expanded.has(category.id);
                const regionId = `perm-${profile.id}-${category.id}`;
                return (
                  <section key={category.id} className="rounded-lg border border-border">
                    <div className="flex items-center gap-2 px-3">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-primary"
                        checked={all}
                        ref={element => { if (element) element.indeterminate = on > 0 && !all; }}
                        onChange={() => onSetKeys(profile.id, keys, !all)}
                        aria-label={`Todas as telas de ${category.title}`}
                      />
                      <h3 className="min-w-0 flex-1">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? regionId : undefined}
                          disabled={expandAll}
                          onClick={() => toggleCategory(category.id)}
                          className="flex min-h-10 w-full items-center gap-2 rounded-md py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default pointer-coarse:min-h-11"
                        >
                          <span className="min-w-0 flex-1">{category.title}</span>
                          <span className="shrink-0 font-normal normal-case tracking-normal tabular-nums">{on} de {keys.length}</span>
                          <ChevronDown className={cn("size-4 shrink-0 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                        </button>
                      </h3>
                    </div>
                    {isOpen && (
                      <div id={regionId} className="grid grid-cols-1 gap-2 border-t border-border p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {category.items.map(item => {
                          const checked = selectedSet.has(item.key);
                          const isLocked = locked.includes(item.key);
                          const lockId = `${regionId}-${item.key.replace(/[^a-z0-9-]/gi, "-")}-lock`;
                          return (
                            <label
                              key={item.key}
                              className={cn(
                                "flex min-h-10 items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors pointer-coarse:min-h-11",
                                isLocked ? "cursor-default" : "cursor-pointer",
                                checked ? "border-primary/45 bg-secondary font-medium text-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isLocked}
                                aria-describedby={isLocked ? lockId : undefined}
                                onChange={() => onToggleKey(profile.id, item.key)}
                                className="mt-0.5 size-4 shrink-0 accent-primary"
                              />
                              <span className="min-w-0 flex-1">
                                {item.label}
                                {isLocked && (
                                  <span id={lockId} className="mt-0.5 flex items-center gap-1 text-xs font-normal text-muted-foreground">
                                    <Lock className="size-3.5 shrink-0" aria-hidden="true" /> Sempre ativa neste perfil, para a administração não perder a própria gestão.
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>

          {/* Barra de salvar: presa ao pé da tela enquanto houver mudança, com o resultado ao lado do botão. */}
          <div className={cn("flex flex-wrap items-center justify-end gap-3 border-t border-border bg-card px-4 py-3 max-md:pr-20", dirty && "sticky bottom-0 z-10")}>
            {feedback && <InlineAlert tone={feedback.tone} className="w-full p-2 sm:w-auto sm:flex-1">{feedback.text}</InlineAlert>}
            {dirty && <Badge variant="warn"><Clock aria-hidden="true" />Não salvo</Badge>}
            <Button type="button" disabled={busy || !dirty} onClick={() => onAskSave(profile.id)} className="pointer-coarse:h-11">
              <Save className="size-4" aria-hidden="true" /> {busy ? "Salvando…" : "Salvar permissões"}
            </Button>
          </div>
        </div>
      )}
    </details>
  );
});

function ManagePermissions() {
  const [filter, setFilter] = useState("");
  const [pecFilter, setPecFilter] = useState("");
  const [draftMatrix, setDraftMatrix] = useState<Record<string, string[]>>({});
  const [busyProfile, setBusyProfile] = useState("");
  const [savedProfile, setSavedProfile] = useState("");
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [resetId, setResetId] = useState<RbacProfileId | "">("");
  const [confirmSaveId, setConfirmSaveId] = useState<RbacProfileId | "">("");
  const [openIds, setOpenIds] = useState<Set<string> | null>(null);
  /** Última matriz recebida do servidor: separa o rascunho editado (preservado) do que só espelha o servidor. */
  const serverMatrixRef = useRef<Record<string, string[]> | null>(null);

  const rbacQuery = useQuery({
    queryKey: ["local-rbac-policy"],
    queryFn: ({ signal }) => pecJson<Policy>("rbac", undefined, signal),
    retry: false, refetchOnWindowFocus: false,
  });
  const pecQuery = useQuery({
    queryKey: ["feedback-admin-permissions"],
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof loadFeedbackPermissions>>>("feedback-admin/permissions", undefined, signal),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  // Contas ativas afetadas, lidas só quando a confirmação abre; quem não gere usuários simplesmente não vê a contagem.
  const usersQuery = useQuery({
    queryKey: ["local-users"],
    queryFn: () => pecJson<UsersList>("users"),
    enabled: Boolean(confirmSaveId),
    retry: false, staleTime: 30_000,
  });

  // Cada nova leitura do servidor atualiza só os perfis sem edição pendente; rascunhos não salvos de outros perfis ficam.
  useEffect(() => {
    const matrix: Record<string, string[]> | undefined = rbacQuery.data?.matrix;
    if (!matrix) return;
    const previousServer = serverMatrixRef.current;
    serverMatrixRef.current = matrix;
    setDraftMatrix(previous => {
      const next: Record<string, string[]> = {};
      for (const [id, keys] of Object.entries(matrix)) {
        const draft = previous[id];
        const edited = draft !== undefined && previousServer !== null && !sameKeys(draft, previousServer[id] ?? []);
        next[id] = edited ? draft : [...keys];
      }
      return next;
    });
  }, [rbacQuery.data]);

  /** Depois de salvar ou restaurar um perfil, o rascunho dele passa a ser o que o servidor gravou. */
  async function syncProfileFromServer(profileId: RbacProfileId) {
    const fresh = await rbacQuery.refetch();
    const saved = fresh.data?.matrix?.[profileId];
    if (saved) setDraftMatrix(previous => ({ ...previous, [profileId]: [...saved] }));
  }

  const policy = rbacQuery.data;
  const allCategories = useMemo(() => policy?.categories ?? [], [policy]);
  const term = filter.trim().toLowerCase();
  // O filtro separa as duas buscas: o nome do perfil escolhe perfis; o nome de uma tela mostra só essa tela em cada perfil.
  const matchedCategories = useMemo(() => {
    if (!term) return [] as Category[];
    return allCategories.flatMap(category => {
      if (category.title.toLowerCase().includes(term)) return [category];
      const items = category.items.filter(item => item.label.toLowerCase().includes(term));
      return items.length ? [{ ...category, items }] : [];
    });
  }, [allCategories, term]);
  const itemMatch = matchedCategories.length > 0;
  const profileMatches = useCallback((profile: Profile) =>
    !term || profile.label.toLowerCase().includes(term) || profile.description.toLowerCase().includes(term), [term]);
  const visibleProfiles = (policy?.profiles ?? []).filter(profile => profileMatches(profile) || itemMatch);

  // Ao buscar uma tela, os perfis abrem para mostrar onde ela está marcada.
  useEffect(() => {
    if (term && itemMatch && policy) setOpenIds(new Set(policy.profiles.map(profile => profile.id)));
  }, [term, itemMatch, policy]);

  const firstId = policy?.profiles[0]?.id;
  const isOpen = (id: string) => (openIds ? openIds.has(id) : id === firstId);
  const handleOpenChange = useCallback((profileId: string, open: boolean) => {
    setOpenIds(previous => {
      const base = new Set(previous ?? (firstId ? [firstId] : []));
      if (open === base.has(profileId)) return previous ?? base;
      if (open) base.add(profileId); else base.delete(profileId);
      return base;
    });
  }, [firstId]);

  const clearProfileFeedback = useCallback((profileId: string) => {
    setSavedProfile(previous => (previous === profileId ? "" : previous));
    setFeedback(previous => {
      if (!(profileId in previous)) return previous;
      const next = { ...previous };
      delete next[profileId];
      return next;
    });
  }, []);

  const togglePermission = useCallback((profileId: string, key: string) => {
    if (lockedFor(profileId).includes(key)) return;
    clearProfileFeedback(profileId);
    setDraftMatrix(previous => {
      const current = new Set(previous[profileId] ?? []);
      if (current.has(key)) current.delete(key);
      else current.add(key);
      return { ...previous, [profileId]: withLocked(profileId, current) };
    });
  }, [clearProfileFeedback]);

  const setPermissions = useCallback((profileId: string, keys: readonly string[], on: boolean) => {
    clearProfileFeedback(profileId);
    setDraftMatrix(previous => {
      const current = new Set(previous[profileId] ?? []);
      for (const key of keys) {
        if (on) current.add(key); else current.delete(key);
      }
      return { ...previous, [profileId]: withLocked(profileId, current) };
    });
  }, [clearProfileFeedback]);

  async function saveProfile(profileId: RbacProfileId) {
    const label = policy?.profiles.find(profile => profile.id === profileId)?.label ?? profileId;
    setBusyProfile(profileId);
    clearProfileFeedback(profileId);
    try {
      const response = await fetch(`/api/local/rbac/${profileId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: withLocked(profileId, draftMatrix[profileId] ?? []) }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível salvar permissões.");
      setSavedProfile(profileId);
      setFeedback(previous => ({ ...previous, [profileId]: { tone: "success", text: `Permissões de ${label} salvas. Já valem para as sessões abertas com este perfil.` } }));
      await syncProfileFromServer(profileId);
    } catch (err) {
      setFeedback(previous => ({ ...previous, [profileId]: { tone: "error", text: err instanceof Error ? err.message : "Falha ao salvar permissões." } }));
    } finally {
      setBusyProfile("");
      setConfirmSaveId("");
    }
  }

  async function resetProfile(profileId: RbacProfileId) {
    setBusyProfile(profileId);
    clearProfileFeedback(profileId);
    try {
      const response = await fetch(`/api/local/rbac/${profileId}/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível restaurar o padrão.");
      setDraftMatrix(previous => ({ ...previous, [profileId]: [...DEFAULT_RBAC_MATRIX[profileId]] }));
      setSavedProfile(profileId);
      setFeedback(previous => ({ ...previous, [profileId]: { tone: "success", text: "Permissões restauradas para o padrão do perfil." } }));
      await syncProfileFromServer(profileId);
    } catch (err) {
      setFeedback(previous => ({ ...previous, [profileId]: { tone: "error", text: err instanceof Error ? err.message : "Falha ao restaurar permissões." } }));
    } finally {
      setBusyProfile("");
      setResetId("");
    }
  }

  const askReset = useCallback((profileId: RbacProfileId) => setResetId(profileId), []);
  const askSave = useCallback((profileId: RbacProfileId) => setConfirmSaveId(profileId), []);

  const resetTarget = (policy?.profiles ?? []).find(profile => profile.id === resetId) ?? null;
  const saveTarget = (policy?.profiles ?? []).find(profile => profile.id === confirmSaveId) ?? null;
  const saveDiff = useMemo(() => {
    if (!saveTarget || !policy) return { added: [] as string[], removed: [] as string[] };
    const next = new Set(withLocked(saveTarget.id, draftMatrix[saveTarget.id] ?? []));
    const current = new Set(policy.matrix[saveTarget.id] ?? []);
    return {
      added: [...next].filter(key => !current.has(key)).map(key => permissionLabel(policy.categories, key)),
      removed: [...current].filter(key => !next.has(key)).map(key => permissionLabel(policy.categories, key)),
    };
  }, [saveTarget, policy, draftMatrix]);
  const affectedAccounts = saveTarget && usersQuery.data
    ? usersQuery.data.filter(user => user.rbacProfileId === saveTarget.id && user.status === "active").length
    : null;
  const pecRows = (pecQuery.data ?? []).filter(row => row.profile.toLowerCase().includes(pecFilter.trim().toLowerCase()));

  function diffList(title: string, items: string[], icon: ReactNode, tone: string) {
    if (!items.length) return null;
    return (
      <div className="space-y-1">
        <p className={cn("flex items-center gap-1.5 text-sm font-semibold", tone)}>{icon}{title} <span className="tabular-nums">({items.length})</span></p>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
          {items.slice(0, 10).map(label => <li key={label}>{label}</li>)}
          {items.length > 10 && <li className="list-none text-muted-foreground">e mais {items.length - 10}</li>}
        </ul>
      </div>
    );
  }

  return (
    <Tabs defaultValue="rbac" className="space-y-4">
      <TabsList className="h-auto w-full justify-start overflow-x-auto sm:w-auto">
        <TabsTrigger value="rbac" className="pointer-coarse:min-h-11"><Shield className="size-4" aria-hidden="true" /> Permissões por perfil (RBAC)</TabsTrigger>
        <TabsTrigger value="pec" className="pointer-coarse:min-h-11"><Users className="size-4" aria-hidden="true" /> Perfis do PEC</TabsTrigger>
      </TabsList>

      <TabsContent value="rbac" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block w-full max-w-md space-y-1 text-sm">
            <span className="font-medium text-foreground">Filtrar perfil ou tela</span>
            <Input value={filter} maxLength={100} placeholder="Ex.: Enfermeiro, Saúde Bucal, CEO…" onChange={e => setFilter(e.target.value)} />
          </label>
          {policy?.updatedAt && (
            <p className="text-xs tabular-nums text-muted-foreground">Última atualização: {time.format(new Date(policy.updatedAt))}</p>
          )}
        </div>

        {rbacQuery.isPending && <TableSkeleton rows={8} columns={6} label="Carregando as permissões dos perfis…" />}
        {rbacQuery.isError && (
          <InlineAlert tone="error" action={<RetryButton busy={rbacQuery.isFetching} onRetry={() => void rbacQuery.refetch()} />}>
            Não foi possível carregar as permissões. {rbacQuery.error.message}
          </InlineAlert>
        )}
        {policy && term && !visibleProfiles.length && (
          <div role="status" className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
            <Inbox className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="flex-1 text-sm text-foreground">Nenhum perfil ou tela corresponde a “{filter.trim()}”.</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setFilter("")} className="h-9 text-sm pointer-coarse:h-11">Limpar filtro</Button>
          </div>
        )}

        <section className="space-y-3" aria-label="Perfis RBAC">
          {visibleProfiles.map(profile => {
            const onlyMatches = Boolean(term) && itemMatch && !profileMatches(profile);
            return (
              <ProfilePermissions
                key={profile.id}
                profile={profile}
                selected={draftMatrix[profile.id] ?? policy?.matrix[profile.id] ?? []}
                saved={policy?.matrix[profile.id] ?? []}
                categories={onlyMatches ? matchedCategories : allCategories}
                open={isOpen(profile.id)}
                expandAll={onlyMatches}
                busy={busyProfile === profile.id}
                justSaved={savedProfile === profile.id}
                feedback={feedback[profile.id]}
                onOpenChange={handleOpenChange}
                onToggleKey={togglePermission}
                onSetKeys={setPermissions}
                onAskReset={askReset}
                onAskSave={askSave}
              />
            );
          })}
        </section>
      </TabsContent>

      <AlertDialog open={Boolean(saveTarget)} onOpenChange={open => { if (!open && !busyProfile) setConfirmSaveId(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Salvar as permissões de {saveTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              As mudanças valem na hora para as sessões abertas com este perfil.{" "}
              {affectedAccounts !== null
                ? `Afeta ${formatPecNumber.format(affectedAccounts)} ${affectedAccounts === 1 ? "conta ativa" : "contas ativas"}.`
                : usersQuery.isFetching ? "Contando as contas com este perfil…" : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-[40vh] space-y-3 overflow-y-auto">
            {diffList("Passa a ver", saveDiff.added, <Plus className="size-4" aria-hidden="true" />, "text-status-ok-text")}
            {diffList("Deixa de ver", saveDiff.removed, <Minus className="size-4" aria-hidden="true" />, "text-destructive-text")}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busyProfile)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busyProfile)}
              onClick={event => { event.preventDefault(); if (saveTarget) void saveProfile(saveTarget.id); }}
            >
              {saveTarget && busyProfile === saveTarget.id ? "Salvando…" : "Salvar permissões"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(resetTarget)} onOpenChange={open => { if (!open && !busyProfile) setResetId(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurar o padrão de {resetTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              As permissões personalizadas deste perfil são descartadas e o padrão vale na hora para todas as sessões com este perfil.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busyProfile)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busyProfile)}
              onClick={event => { event.preventDefault(); if (resetTarget) void resetProfile(resetTarget.id); }}
            >
              {resetTarget && busyProfile === resetTarget.id ? "Restaurando…" : "Restaurar padrão"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TabsContent value="pec" className="space-y-4">
        <label className="block max-w-md space-y-1 text-sm font-medium text-foreground">Buscar perfil do PEC<Input value={pecFilter} maxLength={100} onChange={e => setPecFilter(e.target.value)} /></label>
        <p className="text-sm text-muted-foreground">Perfis ativos e concessões originais observadas na base do PEC (somente leitura).</p>
        <Pending query={pecQuery} count={pecRows.length} filtered={Boolean(pecFilter.trim())} onClear={() => setPecFilter("")} />
        <div className="grid gap-2 md:grid-cols-2">
          {pecRows.map(row => (
            <details key={row.profile} className="rounded-lg border border-border bg-card p-3 text-sm">
              <summary className="flex min-h-9 cursor-pointer items-center font-medium text-foreground pointer-coarse:min-h-11">
                {row.profile} · <span className="ml-1 tabular-nums">{formatPecNumber.format(row.resources.length)}</span>&nbsp;recursos
              </summary>
              <ul className="mt-2 list-inside list-disc space-y-1 text-foreground">{row.resources.map(name => <li key={name}>{name}</li>)}</ul>
            </details>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}

/* ---------------------------------------------------------------- Sincronização ---------------------------------------------------------------- */

/** "AAAA-MM-DD HH:MI" do PEC em "DD/MM/AAAA HH:MI". */
function formatSyncAt(value: string | null) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/);
  if (!match) return value ?? "—";
  return `${match[3]}/${match[2]}/${match[1]}${match[4] ? ` ${match[4]}` : ""}`;
}

function ReadSync() {
  const query = useQuery({
    queryKey: ["feedback-admin-sync"],
    queryFn: ({ signal }) => pecJson<Awaited<ReturnType<typeof loadFeedbackSync>>>("feedback-admin/sync", undefined, signal),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  const rows = query.data ?? [];
  return <div className="space-y-4">
    <p className="max-w-[75ch] text-sm text-muted-foreground">Sessões registradas na própria instalação do PEC nos últimos 30 dias. Os registros da cópia podem estar defasados em relação aos sistemas municipais.</p>
    <Pending query={query} count={rows.length} />
    {rows.length > 0 && <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table aria-label="Sessões de sincronização do PEC"><TableHeader><TableRow className="bg-muted">
        {["Origem", "Última sincronização", "Sessões", "Sessões encerradas"].map(label => <TableHead key={label}>{label}</TableHead>)}
      </TableRow></TableHeader><TableBody>{rows.map(row => <TableRow key={row.origin}>
        <TableCell>{row.origin}</TableCell>
        <TableCell className="whitespace-nowrap tabular-nums">{formatSyncAt(row.last)}</TableCell>
        <TableCell className="tabular-nums">{formatPecNumber.format(row.sessions)}</TableCell>
        <TableCell className="tabular-nums">{formatPecNumber.format(row.finished)}</TableCell>
      </TableRow>)}</TableBody></Table>
    </div>}
  </div>;
}

export function FeedbackAdminPage({ view }: { view: View }) {
  const content: Record<View, ReactNode> = {
    audit: <ReadAudit />,
    permissions: <ManagePermissions />,
    sync: <ReadSync />,
    users: <LocalUsers />,
  };
  const actions = view === "permissions"
    ? <Link to="/administracao/gerenciar-usuarios" className={linkCls}><Users className="size-4" aria-hidden="true" />Gerenciar usuários</Link>
    : null;
  return <AdminFrame title={titles[view]} subtitle={subtitles[view]} actions={actions}>{content[view]}</AdminFrame>;
}
