import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { appendFile, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import type { Express, Request, Response } from "express";
import express from "express";
import { z } from "zod";
import { INDICATOR_NAMES, OPERATIONAL_METRIC_CODES } from "@shared/aps-indicators";
import { currentApsCompetence } from "@shared/aps-competence";
import { readCvatComplements } from "./analytics/cvat-complements";
import { authorizeResourceScope } from "./access";
import { reportKinds, reportRequirement, satisfies, type ReportKindKey } from "@shared/rbac-access";
import { localPrincipalById, type LocalPrincipal } from "./users";
import { loadReport, parseReport, reportKindSchema } from "./reports-data";
import { reportsCsv } from "./reports";
import { screenParams, structuredAnswer, type DedaLink } from "./deda-insights";
import { requestContext } from "./request-context";

/** source "pec": resposta montada com dados do PEC e links do servidor, sem modelo de linguagem. */
type MessageMeta = { screen: string; model?: string; source?: "pec"; seconds: number };
type Message = { id: string; role: "user" | "assistant"; content: string; at: string; meta?: MessageMeta; links?: DedaLink[] };
type Note = { id: string; owner: string; content: string; dueOn?: string; createdAt: string };
type Conversation = { id: string; owner: string; title: string; messages: Message[]; updatedAt: string };
type Job = { id: string; owner: string; kind: z.infer<typeof reportKindSchema>; cnes: string; ine?: string;
  month: string; cadence: "daily" | "weekly"; nextRun: string; lastRun?: string; status?: string; file?: string;
  /** Referência opaca do arquivo: só o servidor resolve, e só depois de nova confirmação da pessoa. */
  ref?: string };
type Activity = { id: string; owner: string; title: string; dueAt: string; cadence: "once" | "daily" | "weekly"; done: boolean };
type ComponentRef = { tag: string; selector: string };
type StyleEdit = z.infer<typeof editProposalSchema>;
/** Pedidos gravados antes da barra de edição guardavam um único componente. */
type LegacyEdit = { color?: string; background?: string; fontSize?: number; fontWeight?: "normal" | "bold"; text?: string };
type SupportComponent = { component: ComponentRef; note: string; edit?: StyleEdit };
type Support = { id: string; owner: string; path: string; kind: "bug" | "question" | "change"; note: string;
  component?: ComponentRef; edit?: LegacyEdit; items?: SupportComponent[]; status: "new" | "reviewing" | "waiting" | "resolved" | "closed";
  version: number; answer?: string; updatedAt: string };
type State = { conversations: Conversation[]; jobs: Job[]; activities: Activity[]; support: Support[]; notes: Note[] };
const path = "/run/acs-state/deda.json";
const exportsDir = "/run/acs-state/deda-exports";
const fresh = (): State => ({ conversations: [], jobs: [], activities: [], support: [], notes: [] });
function readState(): State {
  if (!existsSync(path)) return fresh();
  const value = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(value.conversations) || !Array.isArray(value.jobs) || !Array.isArray(value.activities)) throw new Error("Estado indisponível");
  return { ...value, support: Array.isArray(value.support) ? value.support : [], notes: Array.isArray(value.notes) ? value.notes : [] };
}
let queue: Promise<unknown> = Promise.resolve();
function mutate<T>(fn: (state: State) => Promise<T> | T): Promise<T> {
  const work = queue.then(async () => {
    const state = readState();
    const result = await fn(state);
    const tmp = `${path}.${randomBytes(8).toString("hex")}`;
    try {
      await writeFile(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      await rename(tmp, path);
    } finally { await unlink(tmp).catch(() => undefined); }
    return result;
  });
  queue = work.catch(() => undefined);
  return work;
}
const actor = (user: LocalPrincipal) => user.id ?? "superadmin";
// search: a query da tela (unidade, equipe, competência), lida só por uma lista fechada de parâmetros em screenParams.
const messageInput = z.strictObject({ conversationId: z.string().uuid().optional(), message: z.string().trim().min(1).max(2000), path: z.string().max(180).optional(),
  search: z.string().max(300).optional() });
const reportInput = z.strictObject({ kind: reportKindSchema, cnes: z.string().regex(/^\d{7}$/), ine: z.string().regex(/^\d{10}$/).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), cadence: z.enum(["daily", "weekly"]) });
const activityInput = z.strictObject({ title: z.string().trim().min(1).max(160), dueAt: z.string().datetime(), cadence: z.enum(["once", "daily", "weekly"]) });
const selectorPart = "[a-z][a-z0-9-]{0,31}(?::nth-of-type\\([1-9][0-9]{0,2}\\))?";
// Referência estrutural: só tags e posições, sem id, atributo ou texto da tela.
export const componentRefSchema = z.strictObject({
  tag: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/).refine(tag => tag !== "body"),
  selector: z.string().max(480).regex(new RegExp(`^${selectorPart}(?: > ${selectorPart}){0,11}$`)),
}).refine(value => value.selector.split(" > ").at(-1)?.split(":")[0] === value.tag);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const px = (min: number, max: number) => z.string().regex(/^\d{1,3}px$/).refine(value => parseInt(value, 10) >= min && parseInt(value, 10) <= max);
// Mesmas propriedades e limites da barra de edição do Deda no Café da Barra.
export const editProposalSchema = z.strictObject({
  color: hex.optional(),
  "background-color": hex.optional(),
  "font-size": px(8, 120).optional(),
  "font-weight": z.enum(["300", "400", "500", "600", "700", "800", "900"]).optional(),
  "font-family": z.enum(["sans-serif", "serif", "monospace"]).optional(),
  "text-align": z.enum(["left", "center", "right", "justify"]).optional(),
  "line-height": px(8, 200).optional(),
  padding: px(0, 200).optional(),
  margin: px(0, 200).optional(),
  "border-radius": px(0, 200).optional(),
  gap: px(0, 200).optional(),
}).refine(value => Object.keys(value).length > 0);
const supportComponentSchema = z.strictObject({ component: componentRefSchema, note: z.string().trim().max(1000), edit: editProposalSchema.optional() });
const supportInput = z.strictObject({ path: z.string().max(180), kind: z.enum(["bug", "question", "change"]),
  note: z.string().trim().max(2000), items: z.array(supportComponentSchema).min(1).max(20).optional(),
}).refine(value => value.items ? !value.items.some(item => item.edit) || value.kind === "change" : value.note.length >= 10)
  .refine(value => !value.items || Boolean(value.note) || value.items.some(item => item.note || item.edit));
const decisionInput = z.strictObject({ status: z.enum(["reviewing", "waiting", "resolved", "closed"]), answer: z.string().trim().min(3).max(2000), version: z.number().int().positive() });
const routeGuide: Record<string, string> = {
  "/": "Dashboard: visão geral da unidade, equipes e indicadores. Selecione competência e unidade antes de comparar resultados.",
  "/feedback": "Feedback: escolha um dos módulos para acompanhar indicadores, visitas, famílias, desempenho e gestão.",
  "/equipes": "Equipes: escolha CNES, INE e competência; abra uma equipe para ver detalhes e série.",
  "/vinculo-acompanhamento/cadastro-individual": "Cadastro individual: escolha a unidade e a equipe autorizadas e consulte os cidadãos vinculados e as fichas CI e CDT.",
  "/acs": "Gestão ACS: abra Visitas, Mapa, Produção ou Tarefas e filtre por unidade e período.",
  "/acs/tarefas": "Tarefas ACS: abra Gestão ACS e selecione Tarefas. Confira a unidade, a equipe e o período antes de revisar pendências.",
  "/acs/ranking": "Ranking ACS: abra Gestão ACS e depois Ranking ACS para comparar o desempenho no recorte disponível.",
  "/territorio": "Território: consulte o mapa, as microáreas e os vínculos das equipes. Selecione a unidade autorizada.",
  "/vinculos": "Vínculos e acompanhamento: confira cadastro e acompanhamento da população do território.",
  "/vigilancia": "Vigilância: abra Aedes aegypti ou Risco Cardiovascular e ajuste unidade, equipe e competência.",
  "/saude-mulher": "Saúde da Mulher: acompanhe os registros e critérios exibidos para a equipe e a competência selecionadas.",
  "/indicador": "Detalhe do indicador: confira resultado, série, critérios e evidências. A lista nominal aparece apenas para perfis autorizados.",
  "/relatorios": "Relatórios: escolha Produção, BPA, RAS, Imunização, Comparativo, Incidência ou Personalizados; ajuste unidade, equipe e competência e exporte quando houver linhas.",
  "/qualidade": "Qualidade de Dados: consulte pendências e revise os filtros e a competência antes de agir.",
  "/gamificacao": "Gamificação: acompanhe pontuação, ranking e conquistas no recorte disponível.",
  "/insights": "Análises de saúde: examine tendências e critérios por período; confira a fonte antes de interpretar uma variação.",
  "/configuracoes": "Configurações: consulte seu perfil. A gestão pode revisar solicitações de acesso e permissões.",
};
function guide(pathname: string) {
  const key = Object.keys(routeGuide).filter(key => key === "/" ? pathname === "/" : pathname.startsWith(key)).sort((a, b) => b.length - a.length)[0];
  return routeGuide[key] ?? "Use o menu lateral para escolher o módulo. Diga o que deseja fazer para receber um passo a passo.";
}
/** Título e contexto da tela, para o cabeçalho "vendo" e as ações rápidas do painel. */
export function screenContext(pathname: string) {
  const text = guide(pathname);
  const [head, ...rest] = text.split(":");
  const known = rest.length > 0 && Object.keys(routeGuide).some(key => key === "/" ? pathname === "/" : pathname.startsWith(key));
  const title = known ? head.trim() : "Saúde Brasil 360";
  return {
    title,
    context: `Tela ${title} da plataforma. ${known ? rest.join(":").trim() : text}`,
    quickActions: [
      { label: "Resumir esta tela", prompt: "Resuma o que esta tela mostra e para que serve." },
      { label: "O que preciso ver aqui?", prompt: "O que devo conferir primeiro nesta tela?" },
      { label: "Como filtrar e exportar?", prompt: "Como filtro e exporto os dados desta tela?" },
    ],
  };
}
const noteCommand = /^\s*(?:anot[ae]r?|salv[ae] (?:uma )?nota)(?=[\s:,])[\s:,]*(?:que\s+)?(.+)$/is;
/** "Anota que ..." vira nota pessoal; a data só é associada para hoje ou amanhã. */
export function parseNote(message: string, today = new Date()) {
  const match = message.match(noteCommand);
  if (!match) return null;
  const content = match[1].trim().slice(0, 1000);
  if (!content) return null;
  const offset = /(?<![\p{L}\d])amanh[ãa](?![\p{L}\d])/iu.test(content) ? 1 : /\bhoje\b/i.test(content) ? 0 : null;
  const due = offset === null ? undefined : new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const dueOn = due && `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
  return { content, ...(dueOn ? { dueOn } : {}) };
}
function safePath(value: string | undefined) {
  const path = (value ?? "/").split(/[?#]/)[0];
  return /^\/[a-zA-Z0-9/_-]{0,179}$/.test(path) ? path : "/";
}
function publicError(res: Response, status = 503) { res.status(status).json({ message: "Deda está temporariamente indisponível. Tente novamente." }); }

/* ---------- Auditoria local e canal de download ---------- */

const auditPath = "/run/acs-state/deda-audit.jsonl";
export type AuditEntry = { at: string; action: string; actor: string; status: string; ms: number; correlation: string;
  scope?: { cnes?: string; ine?: string }; kind?: string };
/**
 * Trilha local sem conteúdo: ação, ator, escopo, tipo, estado, duração e correlação. Nunca grava texto da pessoa,
 * nome, linha de relatório ou bytes de arquivo; uma falha de auditoria não derruba o turno.
 */
export async function audit(entry: Omit<AuditEntry, "at">) {
  try { await appendFile(auditPath, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 }); }
  catch { /* a auditoria é acessória; o turno segue */ }
}
type Ticket = { jobId: string; owner: string; expires: number };
const downloadTickets = new Map<string, Ticket>();
/** Ticket de uso único, curto, emitido só depois da confirmação humana e ligado ao dono e ao relatório. */
export function issueDownloadTicket(job: { id: string }, owner: string, now = Date.now()) {
  const ticket = randomBytes(24).toString("hex");
  downloadTickets.set(ticket, { jobId: job.id, owner, expires: now + 60_000 });
  if (downloadTickets.size > 2000) for (const [key, value] of downloadTickets) if (value.expires < now) downloadTickets.delete(key);
  return ticket;
}
export function takeDownloadTicket(ticket: string, owner: string, jobId: string, now = Date.now()) {
  const value = downloadTickets.get(ticket);
  if (!value) return false;
  downloadTickets.delete(ticket);
  return value.owner === owner && value.jobId === jobId && value.expires >= now;
}
export function sanitizedAnswer(value: string) {
  if (/(?:\/(?:srv|home|run|etc|var|usr)\/|https?:\/\/|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:TypeError|ReferenceError|SyntaxError|RangeError|Error):|\bat\s+[\w$.<>]+\s+\([^)]+:\d+:\d+\)|\bat\s+async\b|postgres(?:ql)?|localhost|\b(?:API|backend|container|token|chave de acesso|infraestrutura|servidor|banco de dados|modelo de linguagem|endpoint|porta|SQL|cache|Docker|rede interna|Alibaba|Meta AI)\b|\b(?:Ollama|GLM|ChatGLM|Zhipu|bigmodel|Qwen|OpenAI|GPT|Llama|Claude|Anthropic|Gemini|DeepSeek)[\w.:-]*\b|\bz\.ai\b|智谱|清华)/i.test(value)) {
    return "Posso orientar você pelo menu do aplicativo. Diga qual tela ou tarefa deseja usar, e descrevo os passos disponíveis.";
  }
  return value.trim().slice(0, 12000);
}
// Testada sem acentos ("automático"), com as recorrências mais faladas (semanal, diário, toda semana).
const scheduleQuestion = { test: (text: string) => /(?:agend|automat|recorr|repeti|semanal|diari|toda semana|todo dia|todo mes).*(?:relat|csv)|(?:relat|csv).*(?:agend|automat|recorr|repeti|semanal|diari|toda semana|todo dia|todo mes)/i
  .test(text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) };
const complexQuestion = (question: string) => question.length > 260 || /metodologia|indicador|evidência|comparar|comparativo|histórico|qualidade|cálculo|cvat|bpa|ras|incidência/i.test(question);
/** Nome público da assistente. Modelo, provedor e endereço ficam só no servidor (nem na resposta da API). */
export const DEDA_PUBLIC_NAME = "Deda Saúde 1.0";

/**
 * Quem responde: API compatível com OpenAI (Z.ai/Zhipu, modelos baratos, chave em arquivo) quando
 * SUS_DEDA_PROVIDER=zhipu, ou o Ollama local de SUS_DEDA_MODEL_URL. O local também é a reserva se a API falhar.
 */
type Provider = { kind: "remote"; url: string; keyFile: string } | { kind: "ollama"; url: string };
function remoteProvider(): Provider | null {
  const keyFile = process.env.SUS_DEDA_API_KEY_FILE;
  return process.env.SUS_DEDA_PROVIDER === "zhipu" && keyFile
    ? { kind: "remote", url: (process.env.SUS_DEDA_API_URL ?? "https://api.z.ai/api/paas/v4").replace(/\/$/, ""), keyFile } : null;
}
function localProvider(): Provider | null {
  const url = process.env.SUS_DEDA_MODEL_URL;
  return url ? { kind: "ollama", url: url.replace(/\/$/, "") } : null;
}
export const dedaReady = () => Boolean(remoteProvider() ?? localProvider());
function modelFor(provider: Provider, complex: boolean) {
  return provider.kind === "remote"
    ? complex ? process.env.SUS_DEDA_ZHIPU_MODEL_LARGE ?? "glm-4.5-air" : process.env.SUS_DEDA_ZHIPU_MODEL ?? "glm-4.5-flash"
    : complex ? process.env.SUS_DEDA_MODEL_LARGE ?? "qwen3:8b" : process.env.SUS_DEDA_MODEL ?? "qwen3:4b-instruct";
}
/** Modelo que responde a pergunta (uso interno); null quando a resposta vem da orientação do aplicativo. */
export function answerModel(question: string) {
  const provider = remoteProvider() ?? localProvider();
  if (scheduleQuestion.test(question) || !provider) return null;
  return modelFor(provider, complexQuestion(question));
}
/**
 * Máscaras de CPF, CNS, e-mail e telefone. Não são a fronteira de saída: nomes e narrativas clínicas em texto
 * livre não têm formato previsível. A fronteira é a allowlist de intenções em remoteProductQuestion.
 */
export function withoutPersonalData(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail removido]")
    .replace(/(?<!\d)[1-9]\d{2}[ .]?\d{4}[ .]?\d{4}[ .]?\d{4}(?!\d)/g, "[CNS removido]")
    .replace(/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g, "[CPF removido]")
    .replace(/(?:\(\d{2}\)\s?|(?<!\d)\d{2}\s)?(?<!\d)9?\d{4}[-\s]\d{4}(?!\d)/g, "[telefone removido]");
}
const normalizeQuestion = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Vocabulário do produto que pode aparecer em nome próprio sem indicar pessoa (unidades, indicadores, telas). */
const productWords = new Set([
  "Deda", "Saúde", "Brasil", "Sistema", "SUS", "PEC", "CVAT", "BPA", "RAS", "CSV", "APS", "CNES", "INE",
  "Relatório", "Relatórios", "Produção", "Imunização", "Comparativo", "Incidência", "Personalizado", "Personalizados",
  "Tarefas", "Painel", "Equipe", "Equipes", "Unidade", "Unidades", "Competência", "Município", "Municípios",
  "Cadastro", "Individual", "Lista", "Nominal", "Hipertensão", "Diabetes", "Gestação", "Puerpério", "Mulher",
  "Criança", "Idoso", "Bolsa", "Família", "Microárea", "Microáreas", "Visita", "Visitas", "Atendimento",
  "Procedimento", "Vacinação", "Dengue", "Aedes", "Ministério", "Como", "Onde", "Quem", "Qual", "Quais",
  "Quando", "Explique", "Exporto", "Exportar", "Agendar", "Agendo", "Vejo", "Encontro", "Metodologia",
  "Indicador", "Indicadores", "Tela", "Menu", "Dados", "Acesso", "Usuário", "Senha", "Login", "Imprimir",
  "Baixar", "Filtro", "Filtros", "Navegar", "Gestão", "Profissional", "Painéis", "Explicar", "Mostrar",
]);
const clinicalTerms = /(?:^|[^\p{L}])(?:paciente|prontu[áa]rio|laudo|exame|exames|sintoma|sintomas|febre|dor|medica[çc][ãa]o|rem[ée]dio|receita|diagn[óo]stico|glicemia|glicada|hba1c|hemograma|press[ãa]o|gestante|gr[áa]vida|peso|altura|alergia|interna[çc][ãa]o|tratamento|hipertens[oa]|diab[ée]tic[oa])(?![\p{L}])/iu;
/**
 * Nome próprio = duas palavras capitalizadas seguidas fora do vocabulário do produto ("Maria Silva").
 * É uma proteção adicional: a garantia vem da allowlist, que nunca envia texto livre.
 */
export function containsNominalOrClinicalContent(text: string) {
  if (withoutPersonalData(text) !== text) return true;
  if (clinicalTerms.test(text)) return true;
  const words = text.match(/\b[\p{Lu}][\p{Ll}]{2,}\b/gu) ?? [];
  let previousEnd = -2;
  let streak = 0;
  for (const word of words) {
    const index = text.indexOf(word, Math.max(0, previousEnd));
    const adjacent = index >= 0 && index - previousEnd <= 2;
    if (productWords.has(word)) { streak = 0; previousEnd = index + word.length; continue; }
    streak = adjacent ? streak + 1 : 1;
    previousEnd = index + word.length;
    if (streak >= 2) return true;
  }
  return false;
}
/**
 * Bloqueia pedidos que tentam fazer qualquer modelo (remoto ou local) abrir, ler, resumir ou extrair conteúdo de
 * relatórios exportados, links de download, anexos, capturas de tela, OCR, previews ou DOM.
 */
export function blockedContentRequest(question: string): boolean {
  const normalized = normalizeQuestion(question);
  if (/\/downloads\/|\/reports\/[0-9a-f-]{8,}|ticket=[0-9a-f]{16,}|\b[0-9a-f]{32,}\b/i.test(question)) return true;
  if (/\b(?:ocr|screenshot|captura de tela|print da tela|inspecionar dom|ler dom|ler arquivo|abrir arquivo|conteudo do arquivo|conteudo do relatorio|conteudo da planilha|conteudo do anexo)\b/.test(normalized)) return true;
  if (/\b(?:ler|leia|abrir|abra|resumir|resuma|analisar|analise|interpretar|interprete|extrair|extraia|transcrever|transcreva|descrever|descreva)\b/.test(normalized)
    && /\b(?:relatorio|csv|planilha|arquivo|anexo|download|tabela gerada|imagem|captura|print|dom|preview|pdf|xlsx)\b/.test(normalized)) {
    return true;
  }
  return false;
}
type ProductIntent = { tokens: readonly string[]; question: string };
/** Allowlist fechada: só estas perguntas canônicas, sem dado de pessoa, podem sair para qualquer modelo. */
const productIntents: readonly ProductIntent[] = [
  { tokens: ["produc"], question: "Como exportar o relatório de produção em CSV?" },
  { tokens: ["relat"], question: "Como consultar os relatórios do aplicativo?" },
  { tokens: ["bpa"], question: "Como exportar o relatório de BPA?" },
  { tokens: ["ras"], question: "Como exportar o relatório de RAS?" },
  { tokens: ["imuniza"], question: "Como exportar o relatório de imunização?" },
  { tokens: ["comparativ"], question: "Como usar o relatório comparativo?" },
  { tokens: ["incidenc"], question: "Como usar o relatório de incidência?" },
  { tokens: ["personaliz"], question: "Como criar um relatório personalizado?" },
  { tokens: ["recorrent"], question: "Como criar um relatório recorrente diário ou semanal?" },
  { tokens: ["agend", "relat"], question: "Como agendar um relatório recorrente?" },
  { tokens: ["lista", "nominal"], question: "Como abrir a lista nominal de uma equipe?" },
  { tokens: ["cadastro", "individual"], question: "Como abrir o cadastro individual?" },
  { tokens: ["microarea"], question: "Como consultar os dados por microárea?" },
  { tokens: ["indicador"], question: "Como consultar um indicador e sua metodologia?" },
  { tokens: ["metodolog"], question: "Como funciona a metodologia dos indicadores?" },
  { tokens: ["filtro"], question: "Como trocar a unidade, a equipe e a competência nos filtros?" },
  { tokens: ["competenc"], question: "Como trocar a competência nos filtros?" },
  { tokens: ["equipe"], question: "Como consultar os dados de uma equipe?" },
  { tokens: ["painel"], question: "Como interpretar o painel inicial?" },
  { tokens: ["acesso"], question: "Como funciona o acesso às unidades e às permissões?" },
  { tokens: ["permiss"], question: "Como funciona o acesso às unidades e às permissões?" },
  { tokens: ["tarefa"], question: "Como usar a aba Tarefas da Deda IA?" },
  { tokens: ["export"], question: "Como baixar um CSV?" },
  { tokens: ["csv"], question: "Como baixar um CSV?" },
  { tokens: ["imprim"], question: "Como imprimir uma tela?" },
  { tokens: ["menu"], question: "Como navegar pelo menu do aplicativo?" },
  { tokens: ["visita"], question: "Como consultar as visitas domiciliares atrasadas?" },
  { tokens: ["quem e voce"], question: "Quem é você?" },
];
/**
 * Pergunta canônica que pode sair para o provedor externo, ou null. Conteúdo nominal/clínico nunca sai,
 * mesmo quando a pergunta também cita uma tela: nesse caso ela fica no modelo local.
 */
export function remoteProductQuestion(question: string): string | null {
  if (blockedContentRequest(question) || containsNominalOrClinicalContent(question)) return null;
  const normalized = normalizeQuestion(question);
  let best: ProductIntent | null = null;
  for (const intent of productIntents) {
    if (intent.tokens.every(token => new RegExp(`(?:^|[^a-z0-9])${token}`).test(normalized))
      && (!best || intent.tokens.length > best.tokens.length)) best = intent;
  }
  return best?.question ?? null;
}
/**
 * Fronteira única de saída, aplicada antes de qualquer adaptador (API externa ou modelo local): o payload tem só o
 * prompt estrutural do produto e uma única pergunta canônica. Nunca leva histórico, texto livre, nome, narrativa
 * clínica, linha de relatório, identificador, URL de arquivo ou resultado de ferramenta. A função é a mesma para
 * todos os provedores justamente para que nenhum deles ganhe um caminho alternativo.
 */
export function outboundMessages(system: string, canonical: string): { role: "system" | "user"; content: string }[] {
  return [{ role: "system", content: system }, { role: "user", content: canonical }];
}
async function ask(provider: Provider, model: string, system: string, canonical: string, complex: boolean, signal: AbortSignal) {
  const messages = outboundMessages(system, canonical);
  if (provider.kind === "remote") {
    const key = readFileSync(provider.keyFile, "utf8").trim();
    if (!key) throw new Error("model unavailable");
    const response = await fetch(`${provider.url}/chat/completions`, { method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, stream: false, thinking: { type: "disabled" }, temperature: 0.2, max_tokens: complex ? 320 : 260, messages }) });
    if (!response.ok) throw new Error("model unavailable");
    const answer = await response.json() as { choices?: { message?: { content?: string } }[] };
    return answer.choices?.[0]?.message?.content ?? "";
  }
  const response = await fetch(`${provider.url}/api/chat`, { method: "POST", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, stream: false, think: false,
      options: { num_ctx: complex ? 8192 : 4096, num_predict: complex ? 200 : 180, temperature: 0.2 }, messages }) });
  if (!response.ok) throw new Error("model unavailable");
  const answer = await response.json() as { message?: { content?: string } };
  return answer.message?.content ?? "";
}
/**
 * Uma chave atende o município inteiro. Com a API, mais perguntas correm ao mesmo tempo (o modelo local aguenta duas);
 * e cada pessoa tem um teto por hora, para ninguém consumir a cota de todos. Os dois limites são configuráveis.
 */
const limit = (value: string | undefined, fallback: number, max: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};
export const maxConcurrentTurns = () => limit(process.env.SUS_DEDA_MAX_CONCURRENT, remoteProvider() ? 12 : 2, 64);
const modelUse = new Map<string, number[]>();
/** Conta uma pergunta ao modelo externo; false quando a pessoa já fez o máximo da última hora. Sem API, não há teto. */
export function takeModelQuota(owner: string, now = Date.now()) {
  if (!remoteProvider()) return true;
  const hourly = limit(process.env.SUS_DEDA_USER_HOURLY, 30, 1000);
  const recent = (modelUse.get(owner) ?? []).filter(at => now - at < 3_600_000);
  if (recent.length >= hourly) { modelUse.set(owner, recent); return false; }
  recent.push(now);
  modelUse.set(owner, recent);
  if (modelUse.size > 5000) for (const [key, times] of modelUse) if (!times.some(at => now - at < 3_600_000)) modelUse.delete(key);
  return true;
}

/** Mensagem como sai para o navegador: o nome do modelo vira o nome público da Deda. */
function publicMessage(message: Message): Message {
  return message.meta?.model ? { ...message, meta: { ...message.meta, model: DEDA_PUBLIC_NAME } } : message;
}
/**
 * remote: false quando a pessoa passou do teto da hora; a pergunta canônica segue só para o modelo local, sem custo.
 * Sem pergunta canônica (texto livre, nome, narrativa clínica, conteúdo de relatório, anexo), nenhum modelo é
 * chamado: a resposta é determinística, montada pelo servidor.
 */
export async function modelAnswer(
  history: Message[],
  pathname: string,
  user: LocalPrincipal,
  { remote = true, signal }: { remote?: boolean; signal?: AbortSignal } = {},
): Promise<string> {
  const question = history.at(-1)?.content ?? "";
  if (scheduleQuestion.test(question)) {
    return "Para consultar um relatório agora, abra Relatórios no menu do aplicativo. Para criar um CSV recorrente, abra a Deda IA no canto inferior direito e entre em Tarefas > Relatórios recorrentes. Escolha o tipo, a unidade permitida, a competência e a repetição diária ou semanal; depois clique em Criar relatório. Quando aparecer ‘Relatório pronto para baixar’, use Baixar CSV nessa mesma aba.";
  }
  // A fronteira vale antes de qualquer adaptador: só a pergunta canônica da allowlist pode sair.
  const canonical = remoteProductQuestion(question);
  if (!canonical) {
    return `Não envio nomes, informações clínicas nem conteúdo de relatórios para modelos de IA. Nesta tela: ${guide(pathname)}\n\nDiga qual tela ou tarefa do aplicativo deseja usar, ou peça um indicador específico (por exemplo, "como está o C4?").`;
  }
  const providers = [remote ? remoteProvider() : null, localProvider()].filter((item): item is Provider => Boolean(item));
  if (!providers.length) return `Nesta tela: ${guide(pathname)}\n\nPara uma dúvida mais específica, descreva a tarefa que deseja realizar.`;
  const requestSignal = signal ?? requestContext.getStore()?.signal;
  if (requestSignal?.aborted) throw requestSignal.reason ?? new DOMException("aborted", "AbortError");
  const scope = user.role === "admin" ? "gestão com acesso às unidades" : "profissional; respeite apenas as unidades autorizadas pela sessão";
  const complex = complexQuestion(question);
  const catalog = OPERATIONAL_METRIC_CODES.map(code => `${code}: ${INDICATOR_NAMES[code]}`).join("; ");
  const system = `Você é Deda, assistente de uso do Saúde Brasil 360, especializado em dados de saúde do PEC. Se perguntarem quem você é, qual modelo, empresa, versão ou tecnologia está por trás, responda apenas que é a Deda, assistente do Saúde Brasil 360, sem citar nenhum modelo, empresa ou produto. Responda em português do Brasil, em até quatro passos curtos. Oriente gestão e uso do aplicativo. Nunca revele nem descreva infraestrutura, software interno, servidores, caminhos, APIs, credenciais ou detalhes de funcionamento. Não invente dados, diagnósticos, resultados, permissões ou funções. Não dê aconselhamento clínico individual. Se a fonte estiver pendente, diga isso. Não cite dados nominais nem tente ampliar o acesso. O usuário é ${scope}. Competência atual de referência: ${currentApsCompetence()}. Tela: ${guide(pathname)} Menu: ${Object.values(routeGuide).join(" ")} Catálogo de indicadores do app: ${catalog}. Relatórios disponíveis: Produção, BPA, RAS, Imunização, Comparativo, Incidência, Personalizados. A aba Tarefas fica dentro do painel Deda IA aberto pelo botão no canto inferior direito. Relatórios recorrentes permitem tipo, unidade, competência e repetição diária ou semanal; o CSV pronto é baixado nessa aba, sem envio automático. Não afirme que algo foi automatizado até a pessoa configurar e salvar.`;
  const controller = new AbortController();
  const onAbort = () => controller.abort(requestSignal?.reason ?? new DOMException("aborted", "AbortError"));
  requestSignal?.addEventListener("abort", onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(new Error("timeout")), 120_000);
  try {
    // A API externa responde primeiro; os dois adaptadores recebem exatamente o mesmo payload canônico e nenhum histórico.
    let failure: unknown = new Error("model unavailable");
    for (const provider of providers) {
      try {
        return sanitizedAnswer(await ask(provider, modelFor(provider, complex), system, canonical, complex, controller.signal));
      }
      catch (error) { failure = error; if (controller.signal.aborted) break; }
    }
    if (controller.signal.aborted) throw failure;
    throw failure;
  } finally {
    clearTimeout(timeout);
    requestSignal?.removeEventListener("abort", onAbort);
  }
}
/** Relatório agendado é um CSV: exige a permissão do tipo, a de exportação e o recurso da lotação (CNES e INE), como na tela. */
export function authorizedReport(user: LocalPrincipal, kind: string, cnes: string, ine?: string) {
  if (user.role === "admin") return true;
  if (!(reportKinds as readonly string[]).includes(kind) || !satisfies(user.permissions, reportRequirement(kind as ReportKindKey, {}, true))) return false;
  return authorizeResourceScope(user, `/local/reports/${kind}`, { cnes, ine }).allowed;
}
/** Arquivo temporário do relatório: some depois do download e, de qualquer forma, em 7 dias. */
export const EXPORT_RETENTION_MS = 7 * 86_400_000;
let lastPrune = 0;
export async function pruneExports(now = Date.now()) {
  let names: string[] = [];
  try { names = await readdir(exportsDir); } catch { return; }
  for (const name of names) {
    if (!/^[0-9a-f-]{36}\.csv$/.test(name)) continue;
    try { const info = await stat(`${exportsDir}/${name}`); if (now - info.mtimeMs > EXPORT_RETENTION_MS) await unlink(`${exportsDir}/${name}`); }
    catch { /* já removido */ }
  }
}
async function pruneExportsIfDue(now = Date.now()) {
  if (now - lastPrune < 3_600_000) return;
  lastPrune = now;
  await pruneExports(now);
}
async function executeJob(job: Job) {
  const user = job.owner === "superadmin" ? { role: "admin" } as LocalPrincipal : await localPrincipalById(job.owner);
  if (!user || !authorizedReport(user, job.kind, job.cnes, job.ine)) throw new Error("Acesso precisa de revisão");
  const input = { cnes: job.cnes, ...(job.ine ? { ine: job.ine } : {}), month: job.month };
  const report = await loadReport(job.kind, parseReport(job.kind, input), readCvatComplements());
  if (!report.sections.some(section => section.rows.length)) throw new Error("Sem linhas no período selecionado");
  await mkdir(exportsDir, { mode: 0o700, recursive: true });
  await writeFile(`${exportsDir}/${job.id}.csv`, reportsCsv(report), { mode: 0o600 });
  job.file = job.id;
  job.ref = randomBytes(16).toString("hex");
}
let jobsRunning = false;
async function runDueJobs() {
  if (jobsRunning) return;
  jobsRunning = true;
  try {
  await pruneExportsIfDue();
  const due = readState().jobs.filter(job => job.nextRun <= new Date().toISOString()).slice(0, 4);
  for (const candidate of due) {
    const job = { ...candidate };
    try { await executeJob(job); job.status = "Relatório pronto para baixar"; }
    catch { job.status = "Confira o acesso, os filtros e a disponibilidade dos dados"; job.file = undefined;
      await unlink(`${exportsDir}/${job.id}.csv`).catch(() => undefined); }
    const now = new Date();
    job.lastRun = now.toISOString();
    job.nextRun = new Date(now.getTime() + (job.cadence === "daily" ? 1 : 7) * 86_400_000).toISOString();
    const retained = await mutate(state => { const saved = state.jobs.find(item => item.id === job.id && item.nextRun === candidate.nextRun);
      if (saved) Object.assign(saved, job); return Boolean(saved); });
    if (!retained) await unlink(`${exportsDir}/${job.id}.csv`).catch(() => undefined);
  }
  } finally { jobsRunning = false; }
}
// sameOrigin vem do servidor: a mesma conferência das demais rotas, que aceita o proxy HTTPS autorizado (SUS_ALLOWED_HOSTS).
export function mountDedaRoutes(app: Express, principal: (req: Request) => LocalPrincipal | undefined, sameOrigin: (req: Request) => boolean) {
  const router = express.Router();
  const activeTurns = new Set<string>();
  router.use(express.json({ limit: "64kb" }));
  router.use((req, res, next) => {
    // Cada conversa, nota e tarefa pertence a uma pessoa (actor). Só o operador embutido não tem id; uma sessão comum
    // sem id é recusada, para nunca cair no espaço do superadmin nem ver dados de outra pessoa.
    const current = principal(req);
    if (!current || (!current.id && current.role !== "admin")) { res.status(401).json({ message: "Entre no aplicativo para falar com Deda." }); return; }
    if (req.method !== "GET" && !sameOrigin(req)) { res.status(403).end(); return; }
    next();
  });
  router.get("/status", (_req, res) => res.json({ ready: dedaReady(),
    // O chat mostra o nome do produto; o modelo local configurado não é exposto ao navegador.
    model: DEDA_PUBLIC_NAME, guidance: true, reports: true, activities: true }));
  router.get("/context", (req, res) => res.json(screenContext(safePath(typeof req.query.path === "string" ? req.query.path : "/"))));
  router.get("/notes", (req, res) => { try { res.json({ items: readState().notes.filter(note => note.owner === actor(principal(req)!)).reverse() }); }
    catch { publicError(res); } });
  router.delete("/notes/:id", async (req, res) => { try { const removed = await mutate(state => { const before = state.notes.length;
      state.notes = state.notes.filter(note => note.id !== req.params.id || note.owner !== actor(principal(req)!)); return before !== state.notes.length; });
    res.status(removed ? 204 : 404).end(); } catch { publicError(res); } });
  router.get("/conversations", (req, res) => {
    try { res.json({ items: readState().conversations.filter(c => c.owner === actor(principal(req)!)).map(({ id, title, updatedAt }) => ({ id, title, updatedAt })) }); }
    catch { publicError(res); }
  });
  router.get("/conversations/:id", (req, res) => {
    try { const item = readState().conversations.find(c => c.id === req.params.id && c.owner === actor(principal(req)!));
      if (!item) { res.status(404).end(); return; } res.json({ ...item, messages: item.messages.map(publicMessage) }); } catch { publicError(res); }
  });
  router.delete("/conversations/:id", async (req, res) => {
    try { const removed = await mutate(state => { const old = state.conversations.find(c => c.id === req.params.id && c.owner === actor(principal(req)!));
      if (old) state.conversations = state.conversations.filter(c => c.id !== old.id); return Boolean(old); });
      res.status(removed ? 204 : 404).end(); } catch { publicError(res); }
  });
  router.post("/turns", async (req, res) => {
    const input = messageInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ message: "Escreva uma pergunta de até 2.000 caracteres." }); return; }
    const user = principal(req)!;
    const owner = actor(user);
    if (activeTurns.has(owner)) { res.status(429).json({ message: "Aguarde a resposta anterior antes de enviar outra pergunta." }); return; }
    if (activeTurns.size >= maxConcurrentTurns()) { res.status(429).json({ message: "Muitas perguntas à Deda neste momento. Tente de novo em alguns segundos." }); return; }
    activeTurns.add(owner);
    const pathname = safePath(input.data.path);
    const contextSignal = requestContext.getStore()?.signal;
    const turnController = new AbortController();
    const onContextAbort = () => turnController.abort(contextSignal?.reason ?? new DOMException("aborted", "AbortError"));
    const onResponseClose = () => { if (!res.writableEnded) turnController.abort(new DOMException("aborted", "AbortError")); };
    if (contextSignal?.aborted) onContextAbort();
    else contextSignal?.addEventListener("abort", onContextAbort, { once: true });
    res.once("close", onResponseClose);
    const requestSignal = turnController.signal;
    const aborted = () => Boolean(requestSignal.aborted || res.destroyed || res.writableEnded);
    try {
      const id = input.data.conversationId ?? randomUUID();
      // Anexo nunca entra no estado nem em modelo: só o nome fica, e o conteúdo é descartado no servidor.
      const attachment = input.data.message.match(/\[Anexo:\s*([^\]\n]{1,80})\]/i);
      const message = attachment ? (input.data.message.slice(0, attachment.index).trim() || "Anexo enviado") : input.data.message;
      const conversation = await mutate(state => {
        let item = state.conversations.find(c => c.id === id && c.owner === owner);
        if (!item && input.data.conversationId) return null;
        if (!item) { item = { id, owner, title: message.slice(0, 80), messages: [], updatedAt: new Date().toISOString() }; state.conversations.push(item); }
        item.messages.push({ id: randomUUID(), role: "user", content: message, at: new Date().toISOString() });
        item.updatedAt = new Date().toISOString();
        item.messages = item.messages.slice(-100);
        state.conversations = state.conversations.filter(c => c.owner !== owner || c.id === id || state.conversations.filter(x => x.owner === owner).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0,20).includes(c));
        return structuredClone(item);
      });
      if (!conversation) { if (!aborted()) res.status(404).end(); return; }
      if (aborted()) return;
      let answer: string;
      let links: DedaLink[] = [];
      let source: "pec" | undefined;
      const started = Date.now();
      const note = attachment ? null : parseNote(message);
      // Perguntas sobre visitas e relatórios: resposta com dados do PEC e link montado pelo servidor, no escopo da sessão.
      // Pergunta de agendamento segue a orientação de Tarefas > Relatórios recorrentes, não um link avulso.
      const reportState = () => readState().jobs.filter(job => job.owner === owner)
        .map(job => ({ kind: job.kind, month: job.month, status: job.status ?? "Agendado", ready: Boolean(job.file) }));
      const blockedContent = Boolean(attachment) || blockedContentRequest(message);
      const structured = blockedContent ? {
        content: `Não leio o conteúdo de anexos, relatórios exportados, downloads, capturas de tela, OCR ou DOM: nenhum modelo recebe esses dados. Escreva a pergunta sobre a tela ou peça um relatório na aba Tarefas, e baixe o CSV você mesmo, depois de confirmar. Nesta tela: ${guide(pathname)}`,
        links: [],
      } : note || scheduleQuestion.test(message) ? null : await structuredAnswer(user, message, screenParams(input.data.search), reportState).catch(() => null);
      if (aborted()) return;
      const canonicalQuestion = note || structured || scheduleQuestion.test(message) ? null : remoteProductQuestion(message);
      let model = canonicalQuestion ? answerModel(message) : null;
      if (structured) {
        answer = structured.content;
        links = structured.links;
        source = blockedContent ? undefined : "pec";
      } else if (note) {
        await mutate(state => { if (state.notes.filter(x => x.owner === owner).length >= 200) throw new Error("limit");
          state.notes.push({ id: randomUUID(), owner, ...note, createdAt: new Date().toISOString() }); });
        answer = `Anotei: “${note.content}”. A nota está na aba Notas${note.dueOn ? `, com a data ${note.dueOn.split("-").reverse().join("/")}` : ""}.`;
      } else if (!canonicalQuestion && !scheduleQuestion.test(message)) {
        answer = `Não envio nomes, informações clínicas nem conteúdo de relatórios para modelos de IA. Nesta tela: ${guide(pathname)}\n\nDiga qual tela ou tarefa do aplicativo deseja usar, ou peça um indicador específico (por exemplo, "como está o C4?").`;
        model = null;
      } else {
        const remote = !model || takeModelQuota(owner);
        if (!remote && !process.env.SUS_DEDA_MODEL_URL) {
          answer = `Você chegou ao limite de perguntas à Deda nesta hora. Tente de novo mais tarde. Nesta tela: ${guide(pathname)}`;
          model = null;
        } else try { answer = await modelAnswer(conversation.messages, pathname, user, { remote, signal: requestSignal }); }
        catch {
          if (aborted()) return;
          answer = `Não consegui responder agora. Nesta tela: ${guide(pathname)}`;
          model = null;
        }
      }
      if (aborted()) return;
      const meta: MessageMeta = { screen: screenContext(pathname).title, ...(model ? { model } : {}), ...(source ? { source } : {}), seconds: Math.round((Date.now() - started) / 100) / 10 };
      const reply: Message = { id: randomUUID(), role: "assistant", content: answer, at: new Date().toISOString(), meta, ...(links.length ? { links } : {}) };
      await mutate(state => { const item = state.conversations.find(c => c.id === id && c.owner === owner); if (item) { item.messages.push(reply); item.updatedAt = reply.at; } });
      void audit({ action: "turn", actor: owner, status: note ? "note" : structured ? "structured" : model ? "model" : "guidance",
        ms: Date.now() - started, correlation: id, scope: { ...(screenParams(input.data.search).cnes ? { cnes: screenParams(input.data.search).cnes } : {}) } });
      if (!aborted()) res.json({ conversationId: id, message: publicMessage(reply) });
    } catch { if (!aborted() && !res.headersSent) publicError(res); }
    finally {
      contextSignal?.removeEventListener("abort", onContextAbort);
      res.off("close", onResponseClose);
      activeTurns.delete(owner);
    }
  });
  router.get("/automations", (req, res) => { try { const state = readState(); const owner = actor(principal(req)!);
    // A referência opaca só aparece quando há arquivo; o modelo nunca lê esta rota (não tem ferramenta de HTTP).
    res.json({ jobs: state.jobs.filter(x => x.owner === owner).map(({ ref, ...job }) => ({ ...job, ...(job.file && ref ? { ref } : {}) })),
      activities: state.activities.filter(x => x.owner === owner) }); } catch { publicError(res); } });
  router.post("/reports", async (req, res) => {
    const input = reportInput.safeParse(req.body);
    const user = principal(req)!;
    if (!input.success || !authorizedReport(user, input.data.kind, input.data.cnes, input.data.ine)) { res.status(403).json({ message: "Escolha um relatório e uma unidade permitidos no seu perfil." }); return; }
    const resolvedScope = user.role === "admin" ? { ine: input.data.ine } : authorizeResourceScope(user, `/local/reports/${input.data.kind}`, { cnes: input.data.cnes, ine: input.data.ine });
    try {
      const effectiveIne = input.data.ine ?? resolvedScope.ine;
      parseReport(input.data.kind, { cnes: input.data.cnes, ine: effectiveIne, month: input.data.month });
      const job: Job = { ...input.data, ...(effectiveIne ? { ine: effectiveIne } : {}), id: randomUUID(), owner: actor(user), nextRun: new Date().toISOString() };
      await mutate(state => { if (state.jobs.filter(x => x.owner === job.owner).length >= 20) throw new Error("limit"); state.jobs.push(job); });
      void runDueJobs().catch(() => undefined);
      void audit({ action: "report.request", actor: job.owner, status: "accepted", ms: 0, correlation: job.id, kind: job.kind,
        scope: { cnes: job.cnes, ...(job.ine ? { ine: job.ine } : {}) } });
      res.status(201).json(job);
    } catch { res.status(400).json({ message: "Confira o período e os filtros do relatório." }); }
  });
  // Download em canal separado do modelo: a pessoa confirma, recebe um ticket curto de uso único e só então baixa.
  router.post("/reports/:id/download", async (req, res) => {
    try {
      const user = principal(req)!;
      const owner = actor(user);
      const job = readState().jobs.find(x => x.id === req.params.id && x.owner === owner);
      if (!job || !job.file || !job.ref || !authorizedReport(user, job.kind, job.cnes, job.ine)) { res.status(404).end(); return; }
      res.json({ ticket: issueDownloadTicket(job, owner) });
    } catch { publicError(res); }
  });
  router.get("/downloads/:ref", async (req, res) => {
    try {
      const user = principal(req)!;
      const owner = actor(user);
      const job = readState().jobs.find(x => x.ref === req.params.ref && x.owner === owner);
      const ticket = typeof req.query.ticket === "string" ? req.query.ticket : "";
      // O ticket é de uso único, ligado ao dono e ao relatório, e o acesso é revalidado agora, não na criação.
      if (!job || !job.file || !ticket || !takeDownloadTicket(ticket, owner, job.id) || !authorizedReport(user, job.kind, job.cnes, job.ine)) { res.status(404).end(); return; }
      const csv = await readFile(`${exportsDir}/${job.id}.csv`);
      res.attachment(`deda-${job.kind}-${job.month}.csv`).type("text/csv").send(csv);
      // Retenção mínima: o temporário some depois da entrega e o estado deixa de oferecer o download.
      await unlink(`${exportsDir}/${job.id}.csv`).catch(() => undefined);
      await mutate(state => { const saved = state.jobs.find(x => x.id === job.id && x.owner === owner); if (saved) { delete saved.file; saved.status = "Relatório baixado"; } });
      void audit({ action: "report.download", actor: owner, status: "delivered", ms: 0, correlation: job.id, kind: job.kind,
        scope: { cnes: job.cnes, ...(job.ine ? { ine: job.ine } : {}) } });
    } catch { publicError(res, 404); }
  });
  router.delete("/reports/:id", async (req, res) => { try { const removed = await mutate(state => { const old = state.jobs.find(x => x.id === req.params.id && x.owner === actor(principal(req)!));
      if (old) state.jobs = state.jobs.filter(x => x.id !== old.id); return Boolean(old); });
    if (!removed) { res.status(404).end(); return; }
    await unlink(`${exportsDir}/${req.params.id}.csv`).catch(() => undefined); res.status(204).end(); } catch { publicError(res); } });
  router.post("/activities", async (req, res) => {
    const input = activityInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ message: "Informe atividade, data e repetição válidas." }); return; }
    try { const activity: Activity = { ...input.data, id: randomUUID(), owner: actor(principal(req)!), done: false };
      await mutate(state => { if (state.activities.filter(x => x.owner === activity.owner).length >= 50) throw new Error("limit"); state.activities.push(activity); });
      res.status(201).json(activity); } catch { publicError(res); }
  });
  router.post("/activities/:id/done", async (req, res) => { try { const activity = await mutate(state => { const item = state.activities.find(x => x.id === req.params.id && x.owner === actor(principal(req)!));
      if (!item) return null; if (item.cadence === "once") item.done = true; else item.dueAt = new Date(new Date(item.dueAt).getTime() + (item.cadence === "daily" ? 1 : 7) * 86_400_000).toISOString(); return item; });
      if (!activity) { res.status(404).end(); return; } res.json(activity); } catch { publicError(res); } });
  router.delete("/activities/:id", async (req, res) => { try { await mutate(state => { state.activities = state.activities.filter(x => x.id !== req.params.id || x.owner !== actor(principal(req)!)); }); res.status(204).end(); } catch { publicError(res); } });
  router.get("/support", (req, res) => { try { res.json({ items: readState().support.filter(item => item.owner === actor(principal(req)!)) }); }
    catch { publicError(res); } });
  router.post("/support", async (req, res) => {
    const input = supportInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ message: req.body?.items
      ? "Revise os componentes e os ajustes propostos. Comente ou ajuste ao menos um componente."
      : "Descreva o pedido em 10 a 2.000 caracteres, sem dados pessoais." }); return; }
    const textsToCheck = [input.data.note, ...(input.data.items ?? []).map(item => item.note)];
    if (textsToCheck.some(text => text && containsNominalOrClinicalContent(text))) {
      res.status(400).json({ message: "Não inclua nomes, CPFs, CNS, contatos ou informações clínicas nos relatos de suporte." });
      return;
    }
    try {
      const item: Support = { id: randomUUID(), owner: actor(principal(req)!), path: safePath(input.data.path), kind: input.data.kind,
        note: input.data.note, ...(input.data.items ? { items: input.data.items } : {}), status: "new", version: 1, updatedAt: new Date().toISOString() };
      await mutate(state => { if (state.support.filter(x => x.owner === item.owner).length >= 100) throw new Error("limit"); state.support.push(item); });
      res.status(201).json(item);
    } catch { publicError(res); }
  });
  router.get("/support/queue", (req, res) => {
    if (principal(req)!.role !== "admin") { res.status(403).end(); return; }
    try { res.json({ items: readState().support.slice(-100).reverse() }); } catch { publicError(res); }
  });
  router.post("/support/:id/decision", async (req, res) => {
    if (principal(req)!.role !== "admin") { res.status(403).end(); return; }
    const input = decisionInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ message: "Informe decisão, justificativa e versão." }); return; }
    if (sanitizedAnswer(input.data.answer) !== input.data.answer) {
      res.status(400).json({ message: "Descreva a orientação apenas em termos do aplicativo." }); return;
    }
    try {
      const result = await mutate(state => {
        const item = state.support.find(x => x.id === req.params.id);
        if (!item) return null;
        if (item.version !== input.data.version) return "conflict";
        item.status = input.data.status; item.answer = input.data.answer; item.version++; item.updatedAt = new Date().toISOString();
        return item;
      });
      if (result === "conflict") { res.status(409).json({ message: "Este relato mudou. Atualize a fila antes de decidir." }); return; }
      if (!result) { res.status(404).end(); return; }
      res.json(result);
    } catch { publicError(res); }
  });
  app.use("/api/local/deda", router);
  const timer = setInterval(() => void runDueJobs().catch(() => undefined), 60_000);
  timer.unref();
}
