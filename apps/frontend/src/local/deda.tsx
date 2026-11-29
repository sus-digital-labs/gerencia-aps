// O painel da Deda IA: uma doca à direita que sabe em que tela a pessoa está. Conversa, tarefas, notas e os modos Correções
// e Suporte passam por /api/local/deda; a conversa fica no servidor, por pessoa, e sobrevive a fechar o painel e a trocar
// de tela. Empurra a página em vez de cobri-la (--deda-dock-w), redimensiona pela borda esquerda (arraste ou setas) e fecha
// com Esc quando o foco está nela. Abaixo de 768 px, aberta, cobre a tela (e deixa a página inert); num modo, vira uma folha na
// parte de baixo, que se recolhe a uma barra enquanto a pessoa escolhe o componente na página.
// Abrir: botão do canto, atalho Alt+Shift+D (fora de campos de texto) ou os eventos "deda:open" e "deda:toggle" na window, que o
// cabeçalho e o link de pulo do Layout podem disparar sem importar este módulo.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent,
  type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronRight, Download, History, ListChecks, MessageSquare, MessageSquarePlus, MousePointer2, Pencil, Plus,
  RotateCcw, Send, Square, StickyNote, Trash2, X } from "lucide-react";
// Símbolo oficial em preto sobre fundo branco, com o anel nas cores do Saúde Brasil 360.
import dedaSymbol from "@/assets/brand/deda-simbolo.svg";
import { useAuth } from "@/_core/hooks/useAuth";
import { SectionSkeleton } from "@/components/loading/skeletons";
import { canOpenScreen, reportScreenAnyOf } from "@shared/rbac-access";
import { allows, hasPermission } from "@/lib/access";
import { supportKinds, supportStatus, type DedaMessage, type DedaNote, type DedaStatus,
  type ScreenContext, type Support, DEDA_MODEL_LABEL } from "./deda-api";
import { DedaEditBar, DedaInspector, DedaStyleBar, SupportChanges, useCorrectionMode, useSupportPreview } from "./deda-editor";
import "./deda.css";

type Tab = "chat" | "tarefas" | "notas";
type Mode = "correcoes" | "suporte" | null;
/** O que fazer depois que a pessoa confirma descartar os componentes marcados. */
type Pending = { kind: "close" } | { kind: "leave" } | { kind: "switch"; next: Exclude<Mode, null> };
type Job = { id: string; kind: string; cnes: string; month: string; cadence: string; status?: string; file?: string; ref?: string; lastRun?: string };
type Activity = { id: string; title: string; dueAt: string; cadence: string; done: boolean };
type Team = { cnes: string; unitName: string; ine: string };
/** failed: a pergunta não chegou ao servidor; fica na conversa com "Tentar de novo" e "Editar". */
type LocalTurn = DedaMessage & { local: true; failed?: boolean };
type ConversationSummary = { id: string; title?: string; updatedAt: string };
const reportKinds = [
  ["producao", "Produção"], ["bpa", "BPA"], ["ras", "RAS"], ["imunizacao", "Imunização"],
  ["comparativo", "Comparativo"], ["incidencia", "Incidência"], ["personalizados", "Personalizados"],
] as const;
const WIDTH_KEY = "deda-largura-painel";
const DEFAULT_W = 400, MIN_W = 320, MAX_W = 640, WIDTH_STEP = 16;
const NARROW = "(max-width: 767px)";
const COARSE = "(pointer: coarse)";
const clampW = (value: number) => Math.max(MIN_W, Math.min(MAX_W, Math.round(value)));
const coarsePointer = () => { try { return Boolean(window.matchMedia?.(COARSE).matches); } catch { return false; } };
/** Eventos que outras partes do app disparam para abrir ou alternar a doca. */
export const DEDA_OPEN_EVENT = "deda:open";
export const DEDA_TOGGLE_EVENT = "deda:toggle";
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const thisMonth = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`; };
const shortDate = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const OFFLINE = "Sem conexão com o servidor do painel. Verifique a rede e tente de novo.";
const GENERIC = "Não foi possível concluir. Tente de novo ou envie um relato em Suporte.";

export class DedaHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "DedaHttpError";
  }
}

export function sanitizedClientMessage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const text = raw.trim();
  if (!text) return "";
  if (/(?:\/(?:srv|home|run|etc|var|usr)\/|https?:\/\/|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:TypeError|ReferenceError|SyntaxError|RangeError|Error):|\bat\s+[\w$.<>]+\s+\([^)]+:\d+:\d+\)|\bat\s+async\b|postgres(?:ql)?|\b(?:localhost|sql|docker|backend)\b|\b(?:ollama|zhipu|glm|chatglm|qwen|openai|gpt|llama|anthropic|claude|gemini|deepseek|bigmodel)[\w.:-]*\b|\bz\.ai\b)/i.test(text)) {
    return "";
  }
  return text;
}

/** Erro de rede do navegador (em inglês) vira a orientação em português; a mensagem genérica diz o próximo passo. */
export function failureText(failure: unknown, userAborted = false): string {
  if (userAborted) return "Resposta interrompida.";
  if (failure instanceof DedaHttpError) {
    if (failure.status === 429) {
      return sanitizedClientMessage(failure.message) || "Muitas perguntas em sequência. Aguarde alguns segundos e tente novamente.";
    }
    if (failure.status === 504) return "A resposta da Deda demorou além do esperado. Tente novamente.";
    return sanitizedClientMessage(failure.message) || GENERIC;
  }
  const message = failure instanceof Error ? failure.message : "";
  if ((failure instanceof TypeError && /fetch|network|load failed/i.test(message)) || (typeof navigator !== "undefined" && navigator.onLine === false)) return OFFLINE;
  if (failure instanceof Error && failure.name === "AbortError") return "A resposta da Deda demorou além do esperado. Tente novamente.";
  const safe = sanitizedClientMessage(message);
  if (!safe || safe === "Não foi possível concluir esta ação.") return GENERIC;
  return safe;
}

export async function dedaRequestWithTimeout<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
  timeoutMs = 30_000,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const forward = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", forward, { once: true });
  try {
    const response = await fetch(`/api/local/deda${path}`, {
      method,
      cache: "no-store",
      signal: controller.signal,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { message?: unknown } | null;
      const serverMessage = sanitizedClientMessage(data?.message);
      if (response.status === 429) {
        throw new DedaHttpError(serverMessage || "Muitas perguntas em sequência. Aguarde alguns segundos e tente novamente.", 429);
      }
      if (response.status === 401) {
        throw new DedaHttpError(serverMessage || "Entre no aplicativo para falar com Deda.", 401);
      }
      throw new DedaHttpError(serverMessage || GENERIC, response.status);
    }
    return response.status === 204 ? undefined as T : response.json() as Promise<T>;
  } catch (failure) {
    if (timedOut) throw new DedaHttpError("A resposta da Deda demorou além do esperado. Tente novamente.", 504);
    throw failure;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
  }
}

const request = dedaRequestWithTimeout;
const TABS: [Tab, string, typeof MessageSquare][] = [
  ["chat", "Conversa", MessageSquare],
  ["tarefas", "Tarefas", ListChecks],
  ["notas", "Notas", StickyNote],
];

function Emblem({ size, thinking = false }: { size: number; thinking?: boolean }) {
  return <span className={`deda-emblem ${thinking ? "thinking" : ""}`} style={{ width: size, height: size }} aria-hidden="true">
    <span className="deda-emblem-halo" /><span className="deda-emblem-sweep" /><span className="deda-emblem-ring" />
    <span className="deda-emblem-core"><img src={dedaSymbol} alt="" style={{ width: Math.round(size * 0.56) }} /></span>
  </span>;
}

/** O contador muda a cada segundo; fica fora do leitor de tela, que ouve "Deda está respondendo" uma vez. */
function Synthesizing({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return <span className="deda-synth" aria-hidden="true"><span className="deda-synth-sq" />
    <span className="deda-synth-text">Deda está consultando… <span className="tabular-nums">{Math.max(0, Math.floor((now - since) / 1000))} s</span></span></span>;
}

function ErrorLine({ message, className = "" }: { message: string; className?: string }) {
  return <p className={`deda-err ${className}`} role="alert"><AlertTriangle size={14} aria-hidden="true" /><span>{message}</span></p>;
}

/** Remoção em dois toques: o primeiro pede confirmação (anunciada ao leitor de tela), sem prazo; Esc, sair do botão ou tocar fora cancela. */
function ConfirmButton({ label, ariaLabel, onConfirm }: { label: string; ariaLabel?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!armed) return;
    const down = (event: PointerEvent) => { if (!(event.target instanceof Node) || !button.current?.contains(event.target)) setArmed(false); };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [armed]);
  return <>
    <button ref={button} type="button" className={`deda-btn ${armed ? "is-armed" : ""}`} aria-label={armed ? "Confirmar remoção" : ariaLabel}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }} onBlur={() => setArmed(false)}
      onKeyDown={event => { if (event.key === "Escape" && armed) { event.preventDefault(); event.stopPropagation(); setArmed(false); } }}>
      {armed && <Trash2 size={14} aria-hidden="true" />}{armed ? "Confirmar remoção" : label}</button>
    <span className="sr-only" role="status">{armed ? "Acione de novo para confirmar a remoção. Esc cancela." : ""}</span>
  </>;
}

/** Só links internos (caminho do próprio app, sem outro domínio) para telas que o perfil pode abrir. */
function safeInternalLink(href: string, user: Parameters<typeof canOpenScreen>[0]) {
  if (!href.startsWith("/") || href.startsWith("//") || /[\s\\]/.test(href)) return false;
  return canOpenScreen(user, href.split("?")[0]);
}

/** draft: texto devolvido ao campo (por exemplo, "Editar" numa pergunta que não foi enviada). */
function Composer({ onSend, disabled, placeholder, onError, draft }: { onSend: (text: string) => void; disabled: boolean;
  placeholder: string; onError: (message: string) => void; draft?: { text: string; key: number } }) {
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<{ name: string; text: string } | null>(null);
  // No toque não há Shift: Enter quebra a linha e o envio fica no botão.
  const [touch] = useState(coarsePointer);
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = "auto";
    box.current.style.height = `${Math.min(160, box.current.scrollHeight)}px`;
  }, [input, attachment]);
  useEffect(() => { if (!draft) return; setInput(draft.text); box.current?.focus(); }, [draft]);
  function send() {
    const text = input.trim();
    if (!text || disabled) return;
    setInput(""); setAttachment(null);
    // O conteúdo do arquivo nunca sai do navegador: só o nome, e o servidor responde sem chamar modelo.
    onSend(attachment ? `${text}\n\n[Anexo: ${attachment.name}]`.slice(0, 2000) : text);
  }
  function key(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !touch && !coarsePointer()) { event.preventDefault(); send(); }
  }
  function attach(item: File | undefined) {
    if (!item) return;
    // Só o nome: nenhum byte do arquivo é lido, guardado ou enviado.
    if (!/\.(txt|md|csv)$/i.test(item.name)) { onError("Envie apenas arquivos .txt, .md ou .csv."); return; }
    setAttachment({ name: item.name, text: "" });
  }
  return <div className="deda-composer">
    <textarea ref={box} rows={1} value={input} onChange={event => setInput(event.target.value)} onKeyDown={key} maxLength={2000}
      enterKeyHint={touch ? "enter" : "send"} aria-label="Mensagem para a Deda IA" placeholder={placeholder} />
    {attachment && <div className="deda-attach"><span>{attachment.name}<button type="button" onClick={() => setAttachment(null)} aria-label="Remover anexo" title="Remover anexo"><X size={14} aria-hidden="true" /></button></span></div>}
    <div className="deda-composer-row">
      <input ref={file} type="file" accept=".txt,.md,.csv" hidden onChange={event => void attach(event.currentTarget.files?.[0])} />
      <button type="button" className="deda-ctl" onClick={() => file.current?.click()} aria-label="Anexar arquivo de texto" title="Anexar arquivo de texto — o conteúdo é incluído na mensagem"><Plus size={16} aria-hidden="true" /></button>
      <span className="deda-hint-keys">Enter envia · Shift+Enter quebra linha</span>
      <button type="button" className="deda-send" onClick={send} disabled={disabled || !input.trim()} aria-label="Enviar" title="Enviar"><Send size={16} aria-hidden="true" /></button>
    </div>
  </div>;
}

/** Título de cada tela pelo mesmo /context da doca; guardado por caminho enquanto a página está aberta. */
const screenTitles = new Map<string, string>();
function useScreenTitles(paths: string[]) {
  const [, setVersion] = useState(0);
  const key = Array.from(new Set(paths)).sort().join("|");
  useEffect(() => {
    let current = true;
    const missing = key.split("|").filter(path => path.startsWith("/") && !screenTitles.has(path));
    if (!missing.length) return;
    void Promise.all(missing.map(path => request<ScreenContext>(`/context?path=${encodeURIComponent(path)}`)
      .then(value => { if (value?.title) screenTitles.set(path, value.title); }).catch(() => undefined)))
      .then(() => { if (current) setVersion(value => value + 1); });
    return () => { current = false; };
  }, [key]);
  return (path: string) => screenTitles.get(path) ?? path;
}

/** items: undefined enquanto carrega, null quando a leitura falhou. */
function SupportList({ items, reviewer, pathname, onChanged, onError }: { items: Support[] | null | undefined; reviewer: boolean; pathname: string;
  onChanged: () => void; onError: (message: string) => void }) {
  const review = useSupportPreview();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const screenTitle = useScreenTitles((items ?? []).map(item => item.path));
  async function decide(item: Support, status: string) {
    try {
      await request(`/support/${item.id}/decision`, "POST", { status, answer: (answers[item.id] ?? "").trim(), version: item.version });
      setAnswers(previous => ({ ...previous, [item.id]: "" })); onChanged();
    } catch (failure) { onError(failureText(failure)); }
  }
  if (items === undefined) return <SectionSkeleton lines={3} label={reviewer ? "Carregando a fila de suporte…" : "Carregando os seus relatos…"} className="deda-skeleton" />;
  if (items === null) return <p className="deda-empty-small">Não foi possível carregar {reviewer ? "a fila de suporte" : "os seus relatos"}.
    <button type="button" className="deda-btn" onClick={onChanged}>Tentar de novo</button></p>;
  if (!items.length) return <p className="deda-empty-small">{reviewer ? "Nenhum relato na fila." : "Você ainda não enviou relatos."}</p>;
  return <div className="deda-support-list">{items.map(item => {
    const short = (answers[item.id] ?? "").trim().length < 3;
    const hintId = `deda-decision-hint-${item.id}`;
    return <article key={item.id} className="deda-card" data-part={reviewer ? "deda-fila-item" : "deda-relato"}>
      <div className="deda-card-head"><strong>{supportKinds[item.kind] ?? item.kind}</strong><span>{supportStatus[item.status] ?? item.status}</span></div>
      {item.note && <p>{item.note}</p>}
      <SupportChanges item={item} />
      <small title={item.path}>{screenTitle(item.path)} · protocolo {item.id.slice(0, 8)} · {shortDate(item.updatedAt)}</small>
      {item.answer && <p className="deda-answer">Resposta: {item.answer}</p>}
      {reviewer && <div className="deda-decision">
        {item.path === pathname && item.kind === "change" && <button type="button" aria-pressed={review.active === item.id}
          onClick={() => { const message = review.toggle(item); if (message) onError(message); }}>{review.active === item.id ? "Desfazer prévia" : "Ver prévia"}</button>}
        <textarea aria-label="Resposta para quem relatou" rows={2} maxLength={2000} placeholder="Resposta para quem relatou" value={answers[item.id] ?? ""}
          onChange={event => setAnswers(previous => ({ ...previous, [item.id]: event.target.value }))} />
        {short && <p id={hintId} className="deda-decision-hint">Escreva uma resposta (mín. 3 caracteres) para decidir.</p>}
        <div>{([["reviewing", "Analisar"], ["waiting", "Pedir detalhe"], ["resolved", "Resolver"], ["closed", "Encerrar"]] as const).map(([status, label]) =>
          <button type="button" key={status} className={status === "resolved" ? "is-primary" : undefined} disabled={short} aria-describedby={short ? hintId : undefined} onClick={() => void decide(item, status)}>{label}</button>)}</div>
      </div>}
    </article>;
  })}</div>;
}

/** Competência em mês e ano por extenso (pt-BR), no lugar do campo nativo de mês, que o navegador pode mostrar em inglês. */
function MonthYear({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [year, month] = value.split("-");
  const now = new Date().getFullYear();
  const years = Array.from(new Set([now, now - 1, now - 2, now - 3, Number(year)].filter(Boolean))).sort((a, b) => b - a);
  return <div className="deda-month" role="group" aria-labelledby="deda-month-label"><span id="deda-month-label">Competência</span>
    <div><select required aria-label="Mês da competência" value={month} onChange={event => onChange(`${year}-${event.target.value}`)}>
      {MONTHS.map((name, index) => <option key={name} value={String(index + 1).padStart(2, "0")}>{name}</option>)}</select>
      <select required aria-label="Ano da competência" value={year} onChange={event => onChange(`${event.target.value}-${month}`)}>
        {years.map(option => <option key={option} value={String(option)}>{option}</option>)}</select></div></div>;
}

function DedaTasks({ open, onError }: { open: boolean; onError: (message: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const [kind, setKind] = useState("producao");
  const [cnes, setCnes] = useState("");
  const [month, setMonth] = useState("");
  const [cadence, setCadence] = useState<"daily" | "weekly">("weekly");
  const [activity, setActivity] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [activityCadence, setActivityCadence] = useState<"once" | "daily" | "weekly">("once");
  // Só os relatórios cuja tela o perfil abre e que ele pode exportar; o superadmin vê todos.
  const { user } = useAuth();
  const superadmin = user?.role === "admin";
  const canExport = hasPermission(user, "feature:reports-export");
  const allowedKinds = reportKinds.filter(([value]) => superadmin || (canExport && allows(user, [reportScreenAnyOf(value)])));
  const selectedKind = allowedKinds.some(([value]) => value === kind) ? kind : allowedKinds[0]?.[0] ?? "";
  async function load() {
    try { const state = await request<{ jobs: Job[]; activities: Activity[] }>("/automations"); setJobs(state.jobs); setActivities(state.activities); }
    catch (failure) { onError(failureText(failure)); }
    finally { setLoaded(true); }
  }
  function loadDirectory() {
    setDirectoryFailed(false);
    fetch("/api/local/directory", { cache: "no-store" }).then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status)))).then(data => {
      if (!data) { setDirectoryFailed(true); return; }
      setTeams(data.teams ?? []);
      setCnes(previous => previous || data.teams?.[0]?.cnes || "");
      setMonth(previous => previous || data.month || data.currentMonth || "");
    }).catch(() => setDirectoryFailed(true));
  }
  useEffect(() => {
    if (!open) return;
    void load();
    loadDirectory();
  }, [open]);
  async function act(path: string, method: string, body?: unknown) {
    try { await request(path, method, body); await load(); return true; }
    catch (failure) { onError(failureText(failure)); return false; }
  }
  async function addReport(event: FormEvent) {
    event.preventDefault();
    if (selectedKind) await act("/reports", "POST", { kind: selectedKind, cnes, month: month || thisMonth(), cadence });
  }
  // Download em canal separado: confirmação humana no servidor, ticket curto de uso único e URL opaca.
  async function download(job: Job) {
    if (!job.ref) return;
    try {
      const { ticket } = await request<{ ticket: string }>(`/reports/${job.id}/download`, "POST");
      window.location.assign(`/api/local/deda/downloads/${encodeURIComponent(job.ref)}?ticket=${encodeURIComponent(ticket)}`);
    } catch (failure) { onError(failureText(failure)); }
  }
  async function addActivity(event: FormEvent) {
    event.preventDefault();
    if (await act("/activities", "POST", { title: activity, dueAt: new Date(dueAt).toISOString(), cadence: activityCadence })) { setActivity(""); setDueAt(""); }
  }
  return <section className="deda-scroll deda-tasks" role="tabpanel" id="deda-panel-tarefas" aria-labelledby="deda-tab-tarefas">
    <p className="deda-dim">Lembretes pessoais e relatórios recorrentes, preparados no aplicativo e sem envio automático.</p>
    <h3>Atividades</h3>
    <form onSubmit={addActivity} className="deda-form">
      <label>O que fazer<input required value={activity} onChange={e => setActivity(e.target.value)} maxLength={160} /></label>
      <div className="deda-form-row"><label>Quando<input required type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label>
        <label>Repetição<select value={activityCadence} onChange={e => setActivityCadence(e.target.value as typeof activityCadence)}><option value="once">Uma vez</option><option value="daily">Diária</option><option value="weekly">Semanal</option></select></label></div>
      <button type="submit" className="deda-qa">Salvar atividade</button>
    </form>
    {!loaded && <SectionSkeleton lines={2} label="Carregando atividades e relatórios…" className="deda-skeleton" />}
    {activities.map(item => <article key={item.id} className="deda-card"><p>{item.title}</p>
      <small>{new Date(item.dueAt).toLocaleString("pt-BR")} · {item.done ? "Concluída" : "Pendente"}</small>
      <div className="deda-card-actions">{!item.done && <button type="button" onClick={() => void act(`/activities/${item.id}/done`, "POST")}>Concluir</button>}
        <ConfirmButton label="Remover" ariaLabel={`Remover a atividade ${item.title}`} onConfirm={() => void act(`/activities/${item.id}`, "DELETE")} /></div></article>)}
    <h3>Relatórios recorrentes</h3>
    {allowedKinds.length ? <form onSubmit={addReport} className="deda-form">
      <div className="deda-form-row"><label>Relatório<select value={selectedKind} onChange={e => setKind(e.target.value)}>{allowedKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Unidade<select required value={cnes} onChange={e => setCnes(e.target.value)} aria-describedby={directoryFailed ? "deda-directory-error" : undefined}>{Array.from(new Map(teams.map(team => [team.cnes, team.unitName])).entries()).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
      {directoryFailed && <p id="deda-directory-error" className="deda-err" role="alert"><AlertTriangle size={14} aria-hidden="true" />
        <span>Não foi possível carregar as unidades.</span><button type="button" className="deda-btn" onClick={loadDirectory}>Tentar de novo</button></p>}
      <div className="deda-form-row"><MonthYear value={month || thisMonth()} onChange={setMonth} />
        <label>Repetição<select value={cadence} onChange={e => setCadence(e.target.value as typeof cadence)}><option value="daily">Diária</option><option value="weekly">Semanal</option></select></label></div>
      <button type="submit" className="deda-qa">Criar relatório</button>
    </form> : <p className="deda-dim" role="status">O seu perfil não tem relatórios liberados para exportação recorrente.</p>}
    {jobs.map(job => <article key={job.id} className="deda-card"><p>{reportKinds.find(([value]) => value === job.kind)?.[1]} · {job.month} · {job.cadence === "daily" ? "diário" : "semanal"}</p>
      <small>{job.status ?? "Agendado"}</small>
      <div className="deda-card-actions">{job.file && job.ref && <button type="button" className="deda-link" onClick={() => void download(job)}><Download size={14} aria-hidden="true" /> Baixar CSV</button>}
        <ConfirmButton label="Remover" ariaLabel="Remover o relatório recorrente" onConfirm={() => void act(`/reports/${job.id}`, "DELETE")} /></div></article>)}
  </section>;
}

function DedaNotes({ onError }: { onError: (message: string) => void }) {
  const [notes, setNotes] = useState<DedaNote[]>();
  async function load() {
    try { setNotes((await request<{ items: DedaNote[] }>("/notes")).items); }
    catch (failure) { onError(failureText(failure)); setNotes(previous => previous ?? []); }
  }
  // Sem relógio: carrega ao abrir a aba, depois de cada mudança e quando a pessoa volta para a janela (dados móveis em campo).
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", refresh); window.addEventListener("focus", refresh);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, []);
  async function remove(id: string) {
    try { await request(`/notes/${id}`, "DELETE"); await load(); } catch (failure) { onError(failureText(failure)); }
  }
  return <section className="deda-scroll" data-part="deda-notes" role="tabpanel" id="deda-panel-notas" aria-labelledby="deda-tab-notas">
    <div className="deda-notes-head"><p className="deda-dim">Notas pessoais, sem compromisso nem aviso automático.</p>
      <button type="button" className="deda-btn" onClick={() => void load()}><RotateCcw size={14} aria-hidden="true" />Atualizar</button></div>
    {notes === undefined && <SectionSkeleton lines={3} label="Carregando as notas…" className="deda-skeleton" />}
    {notes?.length === 0 && <p className="deda-empty">Nenhuma nota ainda.<br />Na conversa, diga, por exemplo: “Anota que preciso revisar a lista nominal amanhã”.</p>}
    {notes?.map(note => <article key={note.id} className="deda-card" data-part="deda-note-item"><p>{note.content}</p>
      <div className="deda-note-meta">{note.dueOn && <span>Data associada: {note.dueOn.split("-").reverse().join("/")}</span>}
        <span>Salva em {shortDate(note.createdAt)}</span>
        <ConfirmButton label="Remover" ariaLabel="Remover nota" onConfirm={() => void remove(note.id)} /></div></article>)}
  </section>;
}

export function Deda({ reviewer = false }: { reviewer?: boolean }) {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("chat");
  const [narrow, setNarrow] = useState(false);
  const [width, setWidth] = useState(DEFAULT_W);
  const [ctx, setCtx] = useState<ScreenContext | null>(null);
  const [ctxState, setCtxState] = useState<"loading" | "ready" | "failed">("loading");
  const [ctxAttempt, setCtxAttempt] = useState(0);
  const [status, setStatus] = useState<DedaStatus | null>(null);
  const [conversationId, setConversationId] = useState<string>();
  const [messages, setMessages] = useState<DedaMessage[]>([]);
  const [localTurns, setLocalTurns] = useState<LocalTurn[]>([]);
  const [draft, setDraft] = useState<{ text: string; key: number }>();
  const [live, setLive] = useState<{ since: number; controller: AbortController } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState("");
  const [suggest, setSuggest] = useState(true);
  const [mode, setMode] = useState<Mode>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [supportKind, setSupportKind] = useState<"bug" | "change" | "question">("bug");
  const [submitted, setSubmitted] = useState<{ id: string; kind: Mode } | null>(null);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [past, setPast] = useState<ConversationSummary[] | null>();
  const [myReportsOpen, setMyReportsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [mine, setMine] = useState<Support[] | null>();
  const [queue, setQueue] = useState<Support[] | null>();
  const corr = useCorrectionMode();
  const scroller = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const corner = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const drag = useRef<{ startX: number; startW: number } | null>(null);
  const escape = useRef<() => void>(() => undefined);
  const toggleRef = useRef<(force?: boolean) => void>(() => undefined);
  const sending = live !== null;
  const turns: (DedaMessage | LocalTurn)[] = [...(mode ? [] : messages), ...localTurns];
  // No celular, num modo, a doca vira folha embaixo e se recolhe a uma barra enquanto a pessoa escolhe na página.
  const sheet = narrow && mode !== null;
  const collapsed = sheet && corr.picking && !pending;
  const marked = corr.items.length;
  const quickActions = ctx?.quickActions ?? [];

  useEffect(() => {
    try { const stored = Number(localStorage.getItem(WIDTH_KEY)); if (stored > 0) setWidth(clampW(stored)); } catch { /* sem preferência salva */ }
    const media = window.matchMedia?.(NARROW);
    const apply = () => { setNarrow(Boolean(media?.matches)); if (media?.matches) setOpen(false); };
    apply(); media?.addEventListener?.("change", apply);
    // Esc só fecha a doca quando o foco está nela e nenhuma camada (seletor, diálogo, nota, menu) já tratou a tecla.
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (!dock.current?.contains(document.activeElement)) return;
      escape.current();
    };
    // Alt+Shift+D abre ou fecha a doca de qualquer lugar, menos de dentro de um campo de texto (Alt+D é a barra de endereço).
    const shortcut = (event: KeyboardEvent) => {
      if (event.code !== "KeyD" || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      event.preventDefault();
      toggleRef.current();
    };
    const openEvent = () => toggleRef.current(true);
    const toggleEvent = () => toggleRef.current();
    document.addEventListener("keydown", key);
    document.addEventListener("keydown", shortcut);
    window.addEventListener(DEDA_OPEN_EVENT, openEvent);
    window.addEventListener(DEDA_TOGGLE_EVENT, toggleEvent);
    return () => { media?.removeEventListener?.("change", apply); document.removeEventListener("keydown", key); document.removeEventListener("keydown", shortcut);
      window.removeEventListener(DEDA_OPEN_EVENT, openEvent); window.removeEventListener(DEDA_TOGGLE_EVENT, toggleEvent);
      document.documentElement.style.setProperty("--deda-dock-w", "0px"); };
  }, []);
  // Empurra a página; numa tela estreita a doca aberta cobre a página por cima.
  useEffect(() => { document.documentElement.style.setProperty("--deda-dock-w", open && !narrow ? `${width}px` : "0px"); }, [open, narrow, width]);
  // Celular com a doca cobrindo a tela: o resto da página fica inert, como num diálogo. Na folha de um modo a página continua tocável.
  useEffect(() => {
    const own = dock.current;
    if (!open || !narrow || sheet || !own) return;
    const changed: Element[] = [];
    for (let node: Element | null = own; node && node !== document.body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement?.children ?? [])) {
        if (sibling === node || sibling.hasAttribute("inert") || sibling.hasAttribute("data-deda-root") || sibling.tagName === "SCRIPT") continue;
        sibling.setAttribute("inert", ""); changed.push(sibling);
      }
    }
    return () => changed.forEach(element => element.removeAttribute("inert"));
  }, [open, narrow, sheet]);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setCtx(null); setCtxState("loading");
    request<ScreenContext>(`/context?path=${encodeURIComponent(pathname)}`)
      .then(value => { if (current) { setCtx(value); setCtxState("ready"); } })
      .catch(() => { if (current) setCtxState("failed"); });
    return () => { current = false; };
  }, [open, pathname, ctxAttempt]);
  useEffect(() => {
    if (!open) return;
    request<DedaStatus>("/status").then(setStatus).catch(() => setStatus(null));
    void loadConversation();
  }, [open]);
  // As sugestões abrem a cada abertura e troca de tela; depois de uma pergunta, recolhem a uma linha.
  useEffect(() => { if (open) setSuggest(true); }, [open, pathname]);
  // Fechar o painel sai dos modos e devolve a tela como estava; trocar de tela descarta os componentes marcados.
  useEffect(() => {
    if (!open && mode) leaveMode();
    if (!open) { setPending(null); live?.controller.abort(); }
  }, [open]);
  useEffect(() => { if (corr.active) corr.reset(); setSubmitted(null); setPending(null); }, [pathname]);
  useEffect(() => { if (open && myReportsOpen) void loadMine(); }, [open, myReportsOpen]);
  useEffect(() => { if (open && queueOpen && reviewer) void loadQueue(); }, [open, queueOpen, reviewer]);
  useEffect(() => { if (open && historyOpen) void loadHistory(); }, [open, historyOpen]);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [turns.length, live, submitted]);
  useEffect(() => { if (pending) keepEditing.current?.focus(); }, [pending]);
  // Foco: ao abrir, vai para o campo da conversa (no toque, para a aba ativa, sem abrir o teclado); ao fechar, volta a quem abriu.
  useEffect(() => {
    if (open) {
      const panel = dock.current;
      const composer = narrow || coarsePointer() ? null : panel?.querySelector<HTMLTextAreaElement>(".deda-composer textarea");
      (composer ?? panel?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      const active = document.activeElement;
      if (!active || active === document.body || dock.current?.contains(active)) {
        [opener.current, corner.current, document.querySelector<HTMLElement>("[data-deda-open]")]
          .find(element => element?.isConnected && element.getClientRects().length > 0)?.focus({ preventScroll: true });
      }
    }
    wasOpen.current = open;
  }, [open]);

  function openDock() {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body && !dock.current?.contains(active) ? active : null;
    setOpen(true);
  }
  toggleRef.current = (force?: boolean) => { if (force || !open) { if (!open) openDock(); } else requestClose(); };

  async function fetchConversations() {
    const { items } = await request<{ items: ConversationSummary[] }>("/conversations");
    return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async function loadConversation() {
    try {
      const items = await fetchConversations();
      setPast(items);
      const latest = items[0];
      setConversationId(latest?.id);
      setMessages(latest ? (await request<{ messages: DedaMessage[] }>(`/conversations/${latest.id}`)).messages : []);
    } catch (failure) { setError(failureText(failure)); }
  }
  async function loadHistory() {
    try { setPast(await fetchConversations()); }
    catch (failure) { setError(failureText(failure)); setPast(previous => previous ?? null); }
  }
  async function openConversation(id: string) {
    try {
      const { messages: next } = await request<{ messages: DedaMessage[] }>(`/conversations/${id}`);
      setConversationId(id); setMessages(next); setLocalTurns([]); setError(""); setAnnounce(""); setSuggest(false); setHistoryOpen(false);
    } catch (failure) { setError(failureText(failure)); }
  }
  async function loadMine() {
    try { setMine((await request<{ items: Support[] }>("/support")).items.slice().reverse()); }
    catch (failure) { setError(failureText(failure)); setMine(previous => previous ?? null); }
  }
  async function loadQueue() {
    try { setQueue((await request<{ items: Support[] }>("/support/queue")).items); }
    catch (failure) { setError(failureText(failure)); setQueue(previous => previous ?? null); }
  }
  /** Nova conversa não apaga nada: a anterior continua gravada e aparece em "Conversas anteriores". */
  function newConversation() { setConversationId(undefined); setMessages([]); setLocalTurns([]); setError(""); setAnnounce(""); setSuggest(true); }
  function selectTab(next: Tab) { setTab(next); setError(""); }

  function startMode(next: Exclude<Mode, null>) {
    setError(""); setLocalTurns([]); setSubmitted(null); setTab("chat"); setHistoryOpen(false);
    if (mode === next) { leaveMode(); return; }
    setMode(next); corr.enter();
  }
  /** Sair, trocar de modo ou fechar com componentes marcados pede confirmação: as notas e prévias da sessão se perdem. */
  function enterMode(next: Exclude<Mode, null>) {
    if (mode && marked) { setTab("chat"); setPending(mode === next ? { kind: "leave" } : { kind: "switch", next }); return; }
    startMode(next);
  }
  function requestLeave() {
    if (marked) { setTab("chat"); setPending({ kind: "leave" }); return; }
    leaveMode();
  }
  function requestClose() {
    if (mode && marked) { setTab("chat"); setPending({ kind: "close" }); return; }
    setOpen(false);
  }
  function confirmDiscard() {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.kind === "close") { leaveMode(); setOpen(false); }
    else if (action.kind === "leave") { setError(""); leaveMode(); }
    else { corr.reset(); startMode(action.next); }
  }
  function leaveMode() { corr.leave(); setMode(null); setLocalTurns([]); setSubmitted(null); }
  escape.current = () => { if (pending) setPending(null); else requestClose(); };

  async function send(text: string) {
    if (sending) return;
    setError("");
    if (mode) {
      if (!corr.appendNote(text)) { setError("Selecione um componente na tela antes de descrever a alteração."); return; }
      setLocalTurns(previous => [...previous, { id: `local-${Date.now()}`, role: "user", content: text, at: new Date().toISOString(), local: true }]);
      return;
    }
    const bubble: LocalTurn = { id: `local-${Date.now()}`, role: "user", content: text, at: new Date().toISOString(), local: true };
    setLocalTurns(previous => [...previous, bubble]);
    setSuggest(false);
    const controller = new AbortController();
    setLive({ since: Date.now(), controller });
    setAnnounce("Deda está respondendo");
    try {
      const result = await request<{ conversationId: string }>(
        "/turns",
        "POST",
        { conversationId, message: text, path: pathname, search: search.slice(0, 300) },
        controller.signal,
        125_000,
      );
      setConversationId(result.conversationId);
      const next = (await request<{ messages: DedaMessage[] }>(
        `/conversations/${result.conversationId}`,
        "GET",
        undefined,
        controller.signal,
        30_000,
      )).messages;
      setMessages(next);
      setLocalTurns(previous => previous.filter(turn => turn.id !== bubble.id));
      setAnnounce([...next].reverse().find(turn => turn.role === "assistant")?.content ?? "");
    } catch (failure) {
      // A pergunta fica na conversa, marcada como não enviada, para tentar de novo ou editar sem digitar tudo outra vez.
      setLocalTurns(previous => previous.map(turn => turn.id === bubble.id ? { ...turn, failed: true } : turn));
      const textError = failureText(failure, controller.signal.aborted);
      setAnnounce(textError);
      setError(textError);
    } finally { setLive(null); }
  }
  function retry(turn: LocalTurn) { setLocalTurns(previous => previous.filter(item => item.id !== turn.id)); void send(turn.content); }
  function edit(turn: LocalTurn) { setLocalTurns(previous => previous.filter(item => item.id !== turn.id)); setError(""); setDraft({ text: turn.content, key: Date.now() }); }

  async function submitMode() {
    if (!corr.items.length || busy) return;
    if (!corr.items.some(item => item.note.trim() || Object.keys(item.preview).length)) {
      setError(mode === "correcoes" ? "Anote ou ajuste ao menos um componente antes de enviar." : "Descreva o problema em ao menos um componente."); return;
    }
    setBusy(true); setError("");
    try {
      const report = await request<Support>("/support", "POST", { path: pathname, kind: mode === "correcoes" ? "change" : supportKind, note: "",
        items: corr.items.map(item => ({ component: item.ref, note: item.note.trim(),
          ...(mode === "correcoes" && Object.keys(item.preview).length ? { edit: item.preview } : {}) })) });
      corr.reset(); setLocalTurns([]); setSubmitted({ id: report.id, kind: mode });
      if (myReportsOpen) void loadMine();
      if (queueOpen && reviewer) void loadQueue();
    } catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }

  function persistWidth(value: number) { try { localStorage.setItem(WIDTH_KEY, String(value)); } catch { /* armazenamento indisponível */ } }
  function onHandleDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    drag.current = { startX: event.clientX, startW: width };
    document.documentElement.classList.add("deda-dragging");
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
  }
  function onHandleMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    // Sem botão pressionado o gesto terminou fora do alcance da captura: encerra em vez de redimensionar ao passar o mouse.
    if (event.buttons === 0) { onHandleUp(); return; }
    setWidth(clampW(drag.current.startW + (drag.current.startX - event.clientX)));
  }
  function onHandleUp() {
    if (!drag.current) return;
    drag.current = null;
    document.documentElement.classList.remove("deda-dragging");
    persistWidth(width);
  }
  function onHandleKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const next = event.key === "ArrowLeft" ? width + WIDTH_STEP : event.key === "ArrowRight" ? width - WIDTH_STEP
      : event.key === "Home" ? MIN_W : event.key === "End" ? MAX_W : null;
    if (next === null) return;
    event.preventDefault();
    const value = clampW(next);
    setWidth(value); persistWidth(value);
  }
  function onTabKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const order = TABS.map(([value]) => value);
    const index = order.indexOf(tab);
    const next = event.key === "ArrowRight" ? order[(index + 1) % order.length] : event.key === "ArrowLeft" ? order[(index + order.length - 1) % order.length]
      : event.key === "Home" ? order[0] : event.key === "End" ? order[order.length - 1] : null;
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    document.getElementById(`deda-tab-${next}`)?.focus();
  }

  // Rótulos em caixa normal no código; o estilo de rótulo do DESIGN (caixa alta, espaçamento leve) vem do CSS.
  const bandLabel = mode === "suporte" ? "Suporte · esta tela" : "Sessão de correções · esta tela";
  const discardText = marked === 1 ? "Descartar o componente marcado?" : `Descartar os ${marked} componentes marcados?`;
  const dockClass = ["deda-panel-dock", open && "is-open", mode && "is-correcting", sheet && "is-sheet", collapsed && "is-picking"].filter(Boolean).join(" ");
  const version = DEDA_MODEL_LABEL.replace(/^Deda\s+/, "");
  const source = (meta: NonNullable<DedaMessage["meta"]>) => meta.source === "pec" ? "dados do PEC" : meta.model ? `${DEDA_MODEL_LABEL}, com base no aplicativo` : "orientação do aplicativo";
  const isLocal = (turn: DedaMessage | LocalTurn): turn is LocalTurn => "local" in turn;
  const suggestions = !mode && quickActions.length > 0 && <div className="deda-suggest">
    <button type="button" className="deda-suggest-toggle" aria-expanded={suggest} aria-controls="deda-quick-actions" onClick={() => setSuggest(!suggest)}>
      <span className="deda-band-label">Ações rápidas · esta tela</span><ChevronDown size={16} aria-hidden="true" /></button>
    {suggest && <div id="deda-quick-actions" className="deda-band-row">
      {quickActions.map(action => <button key={action.label} type="button" className="deda-qa" disabled={sending} onClick={() => void send(action.prompt)}>{action.label}</button>)}</div>}
  </div>;
  return <>
    <button ref={corner} type="button" data-deda-root className={`deda-corner ${open ? "is-hidden" : ""}`} onClick={openDock} aria-label="Abrir o painel da Deda IA"
      aria-keyshortcuts="Alt+Shift+D" title="Perguntar à Deda sobre esta tela (Alt+Shift+D)" aria-hidden={open || undefined} tabIndex={open ? -1 : undefined}>
      <Emblem size={32} /><span className="deda-corner-label">Deda</span>
    </button>
    <aside ref={dock} data-deda-root className={dockClass} aria-label="Deda IA" aria-hidden={!open}
      inert={!open} data-narrow={narrow || undefined} style={narrow ? undefined : { width }}>
      {!narrow && <div className="deda-handle" role="separator" aria-orientation="vertical" aria-label="Largura do painel" aria-valuemin={MIN_W} aria-valuemax={MAX_W}
        aria-valuenow={width} aria-valuetext={`${width} pixels`} tabIndex={0} title="Arraste ou use as setas para redimensionar"
        onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp} onLostPointerCapture={onHandleUp} onKeyDown={onHandleKey} />}
      <div className="deda-edge"><button type="button" onClick={requestClose} aria-label="Recolher o painel" title="Recolher o painel"><ChevronRight size={16} aria-hidden="true" /></button></div>
      <div className="sb360-ribbon h-1 w-full shrink-0" aria-hidden="true" />
      {collapsed && <div className="deda-pick-bar" role="status">
        <MousePointer2 size={16} aria-hidden="true" /><span>Escolha um componente na tela</span>
        <button type="button" className="deda-btn" onClick={corr.stopPicking}>Cancelar</button>
      </div>}
      <p className="sr-only" role="status">{announce}</p>
      <header className="deda-head">
        <Emblem size={32} thinking={sending} />
        <div className="deda-head-text">
          <div className="deda-head-name"><strong>Deda</strong><span>{version}</span></div>
          {ctxState === "failed"
            ? <div className="deda-seeing is-failed"><span>Nesta tela: não foi possível identificar a tela.</span>
              <button type="button" className="deda-link-btn" onClick={() => setCtxAttempt(value => value + 1)}><RotateCcw size={12} aria-hidden="true" />Tentar de novo</button></div>
            : ctx ? <details className="deda-seeing"><summary title="Mostrar o que a Deda sabe desta tela"><span>Nesta tela: {ctx.title}</span><ChevronDown size={12} aria-hidden="true" /></summary><p>{ctx.context}</p></details>
            : <div className="deda-seeing">Nesta tela: identificando…</div>}
        </div>
        <button type="button" className="deda-ctl" aria-expanded={historyOpen} aria-controls="deda-history" disabled={Boolean(mode)}
          onClick={() => { selectTab("chat"); setHistoryOpen(!historyOpen); }} aria-label="Conversas anteriores" title="Conversas anteriores"><History size={18} aria-hidden="true" /></button>
        <button type="button" className="deda-ctl deda-ctl-text" onClick={newConversation} aria-label="Nova conversa; a anterior fica gravada" title="Abrir uma conversa nova; a anterior fica gravada">
          <MessageSquarePlus size={18} aria-hidden="true" /><span className="deda-ctl-label">Nova conversa</span></button>
        <button type="button" className="deda-ctl" onClick={requestClose} aria-label="Fechar Deda IA" title="Fechar Deda IA"><X size={18} aria-hidden="true" /></button>
      </header>
      <div className="deda-tabs" role="tablist" aria-label="Seções da Deda IA" onKeyDown={onTabKey}>
        {TABS.map(([value, label, Icon]) => <button key={value} type="button" role="tab" id={`deda-tab-${value}`} aria-controls={`deda-panel-${value}`}
          aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} className={tab === value ? "is-on" : ""} onClick={() => selectTab(value)}><Icon size={14} aria-hidden="true" />{label}</button>)}
      </div>
      {tab === "chat" ? <div className="deda-panel" role="tabpanel" id="deda-panel-chat" aria-labelledby="deda-tab-chat">
        {/* Modos e relatos ficam numa linha própria, separados das perguntas prontas. */}
        <div className="deda-modes" role="group" aria-label="Suporte e correções">
          <button type="button" className={`deda-pill ${mode === "suporte" ? "is-on" : ""}`} aria-pressed={mode === "suporte"} onClick={() => enterMode("suporte")}>
            Suporte{mode === "suporte" && <span aria-hidden="true">×</span>}</button>
          <button type="button" className="deda-pill is-drawer" aria-expanded={myReportsOpen} onClick={() => setMyReportsOpen(!myReportsOpen)}>
            Meus relatos<ChevronDown size={14} aria-hidden="true" /></button>
          {reviewer && <><i className="deda-modes-sep" aria-hidden="true" />
            <button type="button" className={`deda-pill ${mode === "correcoes" ? "is-on" : ""}`} aria-pressed={mode === "correcoes"} onClick={() => enterMode("correcoes")}>
              Correções{mode === "correcoes" && <span aria-hidden="true">×</span>}</button>
            <button type="button" className="deda-pill is-drawer" aria-expanded={queueOpen} onClick={() => setQueueOpen(!queueOpen)}>
              Fila de suporte<ChevronDown size={14} aria-hidden="true" /></button></>}
        </div>
        {historyOpen && !mode && <div className="deda-drawer" id="deda-history" role="region" aria-label="Conversas anteriores">
          {past === undefined ? <SectionSkeleton lines={2} label="Carregando as conversas…" className="deda-skeleton" />
            : past === null ? <p className="deda-empty-small">Não foi possível carregar as conversas.
              <button type="button" className="deda-btn" onClick={() => void loadHistory()}>Tentar de novo</button></p>
            : !past.length ? <p className="deda-empty-small">Nenhuma conversa gravada ainda.</p>
            : <ul className="deda-history">{past.map(item => <li key={item.id}>
              <button type="button" className="deda-history-item" aria-current={item.id === conversationId || undefined} onClick={() => void openConversation(item.id)}>
                <span>{item.title || "Conversa sem título"}</span><small>{shortDate(item.updatedAt)}</small></button></li>)}</ul>}
        </div>}
        {queueOpen && reviewer && <div className="deda-drawer" role="region" aria-label="Fila de suporte"><SupportList items={queue} reviewer pathname={pathname} onChanged={() => void loadQueue()} onError={setError} /></div>}
        {myReportsOpen && <div className="deda-drawer" role="region" aria-label="Meus relatos"><SupportList items={mine} reviewer={false} pathname={pathname} onChanged={() => void loadMine()} onError={setError} /></div>}
        {mode && <div className="deda-band"><p className="deda-band-label">{bandLabel}</p></div>}
        {status && !status.ready && !mode && <div role="status"><details className="deda-limit">
          <summary>Modo orientação: responde pelo menu e pelas telas do aplicativo. <span>Saiba mais</span></summary>
          <p>A Deda Saúde 1.0 também consulta visitas e relatórios. Tarefas, notas e relatos continuam funcionando.</p></details></div>}
        <div ref={scroller} className="deda-scroll deda-turns">
          {turns.length === 0 && !mode && <p className="deda-empty">Nada por aqui ainda.<br />{ctxState === "ready" && quickActions.length
            ? "Pergunte sobre esta tela ou escolha uma ação rápida abaixo." : "Pergunte sobre esta tela."}</p>}
          {turns.map(turn => turn.role === "user"
            ? <div key={turn.id} className={`deda-turn-user ${isLocal(turn) && turn.failed ? "is-failed" : ""}`}><span>{turn.content}</span>
              {isLocal(turn) && turn.failed && <div className="deda-turn-failed">
                <span className="deda-failed-tag"><AlertTriangle size={14} aria-hidden="true" />Não enviada</span>
                <button type="button" className="deda-btn" disabled={sending} onClick={() => retry(turn)}><RotateCcw size={14} aria-hidden="true" />Tentar de novo</button>
                <button type="button" className="deda-btn" onClick={() => edit(turn)}><Pencil size={14} aria-hidden="true" />Editar</button></div>}</div>
            : <div key={turn.id} className="deda-turn-reply" data-part="deda-reply"><span>{turn.content}</span>
              {turn.links?.some(link => safeInternalLink(link.href, user)) && <div className="deda-links" data-part="deda-links">
                {turn.links.filter(link => safeInternalLink(link.href, user)).map(link =>
                  <Link key={link.href} to={link.href} className="deda-link" onClick={() => { if (narrow) setOpen(false); }}><ChevronRight size={14} aria-hidden="true" />{link.label}</Link>)}
              </div>}
              {turn.meta && <div className="deda-meta" data-part="deda-meta">Fonte: {source(turn.meta)} · tela: {turn.meta.screen}</div>}</div>)}
          {suggestions}
          {live && <div className="deda-thinking"><div><Emblem size={18} thinking /><Synthesizing since={live.since} /></div>
            <button type="button" onClick={() => live.controller.abort()} aria-label="Parar a resposta" title="Parar a resposta"><Square size={12} aria-hidden="true" />Parar</button></div>}
          {mode && localTurns.length === 0 && !submitted && <p className="deda-dim deda-mode-help">{mode === "suporte"
            ? "Selecione um componente, descreva o problema ou alteração e envie para análise da equipe. Nenhuma correção será feita automaticamente."
            : "Selecione um componente, ajuste cores e medidas na barra sobre a tela e diga o que deve mudar. Você vê a prévia aqui mesmo, e nada muda no sistema até a gestão revisar."}</p>}
          {submitted && <p className="deda-confirm" role="status" data-part="deda-support-submitted">{submitted.kind === "correcoes" ? "Pedido de edição enviado à gestão" : "Relato enviado para análise"}. Protocolo {submitted.id.slice(0, 8)} · situação: aguardando triagem.</p>}
          {error && <ErrorLine message={error} />}
        </div>
        <div className="deda-foot">
          {pending && <div className="deda-discard" role="alertdialog" aria-labelledby="deda-discard-title" aria-describedby="deda-discard-text">
            <p id="deda-discard-title"><AlertTriangle size={16} aria-hidden="true" /><strong>{discardText}</strong></p>
            <p id="deda-discard-text">As notas e as prévias desta sessão serão perdidas.</p>
            <div><button ref={keepEditing} type="button" className="deda-btn" onClick={() => setPending(null)}>Continuar editando</button>
              <button type="button" className="deda-btn is-danger" onClick={confirmDiscard}><Trash2 size={14} aria-hidden="true" />Descartar</button></div>
          </div>}
          {mode && <>
            {mode === "suporte" && <label className="deda-kind">Tipo de relato<select value={supportKind} onChange={event => setSupportKind(event.target.value as typeof supportKind)}>
              <option value="bug">Não funciona</option><option value="change">Pedir alteração</option><option value="question">Dúvida</option></select></label>}
            <DedaEditBar mode={corr} busy={busy} submitLabel={mode === "suporte" ? "Enviar ao suporte" : "Enviar à gestão"} onSubmit={() => void submitMode()} onClose={requestLeave} />
          </>}
          <Composer onSend={text => void send(text)} disabled={sending} onError={setError} draft={draft}
            placeholder={mode === "suporte" ? "Descreva o problema no componente selecionado…" : mode === "correcoes" ? "Diga o que deve mudar no componente selecionado…" : `Pergunte sobre ${ctx?.title ?? "esta tela"}…`} />
        </div>
      </div> : tab === "tarefas" ? <DedaTasks open={open} onError={setError} /> : <DedaNotes onError={setError} />}
      {tab !== "chat" && error && <ErrorLine message={error} className="deda-tab-error" />}
    </aside>
    {mode && <DedaInspector mode={corr} />}
    {mode === "correcoes" && corr.current && <DedaStyleBar mode={corr} />}
  </>;
}
