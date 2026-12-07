import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { TRPCError } from "@trpc/server";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { parse as parseCookie } from "cookie";
import express, { type Request, type Response } from "express";
import { ZodError } from "zod";
import { currentApsCompetence } from "@shared/aps-competence";
import { localReturnPath } from "@shared/local-navigation";
import { AggregateCache } from "./cache";
import {
  indicatorRequestSchema, lastPecMonth, loadIndicators, localRuleVersion, type LocalPanelData,
} from "./indicators";
import { closePec, pecReady, queryPEC } from "./pec-db";
import { listPecTeams } from "./pec-directory";
import { contributionDetailRequestSchema, contributionRequestSchema, loadContributionDetail, loadContributions, loadRoster, rosterRequestSchema } from "./nominal";
import { credentialsFrom, readOperatorVerifier, verifyOperator } from "./operator-auth";
import { importCvatComplements, readAttendanceEvaluations, readCvatComplements } from "./analytics/cvat-complements";
import { CVAT_FILE_LIMIT } from "./analytics/cvat-files";
import { cvatPublicRequestSchema, importPublicCvatCsv, loadCvatPublic } from "./analytics/cvat-public";
import { authenticateLocalAccount, countPendingUsers, effectiveProfileAfterUpdate, maskCpf, storedUserPermissions, createLocalUser, createUserSchema, deleteLocalUser, listLocalUsers, registerPecUser, registrationSchema, approvePecUser, refreshLocalPrincipal, updateLocalUser, updateUserSchema, listPendingRequests, rejectPecUser, replaceTemporaryPassword, accountUnits, accountRevision, credentialStamp, localPrincipalById, type LocalPrincipal, type PendingRequest } from "./users";
import { approvalScope, coversAll, mayChooseProfile, mayListAccount, mayManageAccount, nurseMayConfirm } from "./approval";
import { canAssignProfile, canGrantPermissions, hasPermission, loadRbacPolicy, resetRbacProfile, resolveUserPermissions, updateRbacProfile, updateRbacProfileSchema } from "./rbac";
import { apiRequirement, landingPath, satisfies } from "@shared/rbac-access";
import { DEFAULT_RBAC_MATRIX, RBAC_PROFILES, isValidRbacProfileId } from "@shared/rbac";
import { clientKey as clientAddress, WindowLimiter } from "./rate-limit";
import { appendFile } from "node:fs/promises";
import { auditAccess, apiPathAllowed, authorizeResourceScope, canReadTeamReports, createApiRbacMiddleware, isAllowedHost, isNominalRoute, matchesSameOrigin, parseAllowedHosts, requestScheme, resolveRequestExportFormat, unitsForResource } from "./access";
import { requireActiveTeam } from "./pec-directory";
import { acsRouter } from "./acs";
import { territoryWorkspaces } from "./territory-workspaces";
import { feedbackReads } from "./feedback-reads";
import { loadFeedbackAlerts, loadFeedbackAudit, loadFeedbackPermissions, loadFeedbackSync, loadExternalSystemsInventory } from "./feedback-admin";
import { deleteBrandingCrest, getBrandingMeta, readBrandingImage, saveBrandingCrest } from "./branding";
import { buildFinancialSummary } from "@shared/aps-financial";
import { INDICATOR_NAMES } from "@shared/aps-indicators";
import { listUrgentCareUnits, loadUrgentCare, urgentCareRequest } from "./urgent-care";
import { ceoRequest, listCeoUnits, loadCeoProduction } from "./ceo";
import { mountReportRoutes } from "./reports";
import { mountDedaRoutes } from "./deda";
import { loadPecFreshness } from "./freshness";
import { requestContext } from "./request-context";
import { localRpc, localAuthenticated } from "./trpc";
import { pecAgendaRouter } from "./visit-agenda";
import { pecBoundaryRouter } from "./territory-boundaries";
import { importSiapsQualityResults, indicatorDivergenceRequest, loadIndicatorDivergences } from "./indicator-divergences";
import { territoryRequestSchema, loadTerritory, qualityRequestSchema, loadQuality, qualityListRequestSchema, loadQualityList,
  gamificationRequestSchema, loadGamification, loadLocalSettings, vigilanceRequestSchema, loadVigilance,
  womensHealthRequestSchema, loadWomensHealth } from "./modules";

const port = 3000;
const cacheSeconds = 300;
const panelCache = new AggregateCache<LocalPanelData>(cacheSeconds * 1000, 128);
const directoryCache = new AggregateCache<Awaited<ReturnType<typeof readDirectory>>>(60_000, 1);
const webRoot = fileURLToPath(new URL("./public", import.meta.url));

const operator = readOperatorVerifier("/run/secrets/operator_login");
const allowedProxyHosts = parseAllowedHosts(process.env.SUS_ALLOWED_HOSTS);
const cookieName = "sus_analytics_web_anton254_session";
const cookieOptions = { httpOnly: true, sameSite: "strict" as const, path: "/" };
function cookieOptionsFor(req: Request) {
  return {
    ...cookieOptions,
    secure: requestScheme(req.get("host") ?? "", req.get("x-forwarded-proto"), allowedProxyHosts) === "https",
  };
}
const sessionLifetime = 8 * 60 * 60 * 1000;
// stamp: marca da credencial no login; se a senha da conta mudar, a sessão antiga deixa de valer.
const sessions = new Map<string, { deadline: number; principal: LocalPrincipal; stamp?: string; nextStamp?: string }>();
const admin: LocalPrincipal = {
  name: "Superadmin", email: null, role: "admin", cnes: null, profession: null,
  ...resolveUserPermissions({ role: "admin" }),
};
const requestPrincipals = new WeakMap<Request, LocalPrincipal>();
function principal(req: Request) {
  const resolved = requestPrincipals.get(req);
  if (resolved) return resolved;
  const key = sessionKey(req);
  return key ? sessions.get(key)?.principal : undefined;
}
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
// Limites por origem e por e-mail, contando só falhas: um profissional errando a senha não trava os colegas,
// e um login certo não zera a contagem de quem tenta adivinhar senhas.
const loginFailuresByClient = new WindowLimiter(20, 10 * 60_000);
// O bloqueio duro vale para o par e-mail+origem; por e-mail, só um teto alto, para ninguém travar a conta de outro.
const loginFailuresByPair = new WindowLimiter(8, 10 * 60_000);
const loginFailuresByEmail = new WindowLimiter(60, 10 * 60_000);
const clientKey = (req: Request) => clientAddress(req, allowedProxyHosts.has((req.get("host") ?? "").toLowerCase()));
let pendingLogins = 0;
const SESSION_LIMIT = 2000;
const SESSIONS_PER_USER = 5;

function sessionKey(req: Request) {
  const token = parseCookie(req.get("cookie") ?? "")[cookieName];
  return token && /^[0-9a-f]{64}$/.test(token) ? digest(token) : undefined;
}

function hasSession(req: Request) {
  const key = sessionKey(req);
  if (!key) return false;
  const session = sessions.get(key);
  if (session && session.deadline > Date.now()) return true;
  sessions.delete(key);
  return false;
}

function revokeSession(req: Request) {
  const key = sessionKey(req);
  if (key) sessions.delete(key);
}

function sameOrigin(req: Request) {
  return matchesSameOrigin(req.get("origin"), req.get("host"), req.get("x-forwarded-proto"), allowedProxyHosts);
}

const app = express();
app.disable("x-powered-by");
app.set("query parser", "simple");

app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  if (!isAllowedHost(req.get("host") ?? "", allowedProxyHosts)) {
    res.status(421).end();
    return;
  }
  next();
});

// Primeira barreira da API: variações de caminho não chegam às rotas, então RBAC, escopo e auditoria nominal
// sempre comparam o caminho exato. O tRPC local (auth.me, auth.logout) confere os nomes por conta própria.
// Observabilidade sem dado pessoal: cada resposta da API leva Server-Timing (visível no DevTools) e as lentas
// (mais de 3 s) viram uma linha de log só com método, caminho canônico, status e duração — nunca a query string.
app.use("/api", (req, res, next) => {
  const started = process.hrtime.bigint();
  // Correlação e cancelamento: cada requisição ganha um id (X-Request-Id) e um sinal que dispara se o cliente desistir.
  const id = randomBytes(6).toString("hex");
  const controller = new AbortController();
  res.setHeader("X-Request-Id", id);
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e6;
  const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => Response;
  res.writeHead = ((...args: unknown[]) => {
    if (!res.headersSent) res.setHeader("Server-Timing", `app;dur=${elapsed().toFixed(1)}`);
    return writeHead(...args);
  }) as typeof res.writeHead;
  res.on("finish", () => {
    const duration = elapsed();
    if (duration > 3_000 && apiPathAllowed(req.path)) console.log(JSON.stringify({ at: new Date().toISOString(), slow: true, id, method: req.method, path: routeTemplate(req.path), status: res.statusCode, ms: Math.round(duration) }));
  });
  // Desistência = a conexão fechou antes de a resposta terminar. O "close" do req não serve: no Node atual ele dispara
  // assim que o corpo do POST termina de ser lido, o que cancelaria login, cadastro e Deda no meio.
  res.on("close", () => {
    if (!res.writableEnded) controller.abort(new Error("cliente desistiu"));
    if (controller.signal.aborted) console.log(JSON.stringify({ at: new Date().toISOString(), cancelled: true, id, method: req.method, path: routeTemplate(req.path), ms: Math.round(elapsed()) }));
  });
  requestContext.run({ signal: controller.signal, id }, next);
});
/** Caminho do log sem identificadores: ids numéricos e UUIDs viram marcadores (nunca dado pessoal no log). */
function routeTemplate(path: string) {
  return path.replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/:id").replace(/\/\d+(?=\/|$)/g, "/:n");
}

app.use("/api", (req, res, next) => {
  if (apiPathAllowed(req.path)) { next(); return; }
  res.status(404).json({ message: "Recurso indisponível no perfil local." });
});

app.get("/healthz", (_req, res) => {
  res.json({ status: "ok" });
});
app.get("/readyz", async (_req, res) => {
  const ready = await pecReady();
  res.status(ready ? 200 : 503).json({ pec: ready ? "available" : "unavailable" });
});

app.get("/criar-conta", (_req, res) => res.sendFile(`${webRoot}/index.html`));

app.get("/login", (req, res) => {
  if (hasSession(req)) res.redirect(302, req.query.next ? localReturnPath(req.query.next) : landingPath(principal(req)));
  else res.sendFile(`${webRoot}/index.html`);
});

app.post("/api/local/auth/login", express.json({ limit: "4kb" }), async (req, res) => {
  if (!sameOrigin(req) || !req.is("application/json")) {
    res.status(403).json({ message: "Abra o formulário de login do SUS Analytics Web." });
    return;
  }
  const now = Date.now();
  const credentials = credentialsFrom(req.body);
  const client = clientKey(req);
  const emailKey = credentials?.email ?? "";
  const wait = Math.max(loginFailuresByClient.blockedFor(client, now),
    emailKey ? Math.max(loginFailuresByPair.blockedFor(`${emailKey} ${client}`, now), loginFailuresByEmail.blockedFor(emailKey, now)) : 0);
  if (wait || pendingLogins >= 6) {
    res.set("Retry-After", String(wait || 2));
    res.status(429).json({ message: "Aguarde antes de tentar entrar novamente." });
    return;
  }
  pendingLogins += 1;
  try {
    const result = credentials && (await verifyOperator(operator, credentials) ? { principal: admin } : await authenticateLocalAccount(credentials));
    if (!result) {
      loginFailuresByClient.hit(client, now);
      if (emailKey) { loginFailuresByPair.hit(`${emailKey} ${client}`, now); loginFailuresByEmail.hit(emailKey, now); }
      res.status(401).json({ message: "E-mail ou senha inválidos." });
      return;
    }
    if ("status" in result) {
      // Conta pendente responde como senha inválida: dizer "aguarda ativação" revelaria, para quem cadastrou um CPF
      // qualquer com o próprio e-mail, se aquele CPF tem vínculo ativo no PEC. A tela de login explica a ativação.
      if (result.status === "pending") { res.status(401).json({ message: "E-mail ou senha inválidos." }); return; }
      if (result.status === "expired") {
        res.status(403).json({ message: "Sua senha temporária expirou. Peça à gestão da sua unidade uma nova senha temporária." }); return;
      }
      res.status(403).json({ message: "Seu acesso está inativo ou o vínculo no PEC mudou. Procure a gestão da sua unidade." });
      return;
    }
    const account = result.principal;
    revokeSession(req);
    for (const [key, session] of sessions) {
      if (session.deadline <= now) sessions.delete(key);
    }
    // Cada pessoa mantém até 5 sessões (computadores e celulares); passar disso encerra a mais antiga dela, não a de um colega.
    const own = [...sessions].filter(([, session]) => account.id ? session.principal.id === account.id : session.principal.role === account.role && !session.principal.id);
    if (own.length >= SESSIONS_PER_USER) sessions.delete(own[0][0]);
    const oldest = sessions.keys().next().value;
    if (sessions.size >= SESSION_LIMIT && oldest !== undefined) sessions.delete(oldest);
    const token = randomBytes(32).toString("hex");
    sessions.set(digest(token), { deadline: now + sessionLifetime, principal: account, stamp: "stamp" in result ? result.stamp : undefined });
    res.cookie(cookieName, token, { ...cookieOptionsFor(req), maxAge: sessionLifetime }).status(204).end();
  } catch {
    res.status(503).json({ message: "Login local temporariamente indisponível." });
  } finally {
    pendingLogins -= 1;
  }
});

app.post("/api/local/auth/logout", (req, res) => {
  if (!sameOrigin(req)) {
    res.status(403).end();
    return;
  }
  revokeSession(req);
  res.clearCookie(cookieName, cookieOptionsFor(req)).status(204).end();
});

// Cadastro: 20 solicitações válidas por hora por origem (um computador compartilhado na unidade) e um teto municipal alto, para uma unidade inteira poder se
// cadastrar no mesmo dia; formulários inválidos têm uma cota própria e não consomem a das solicitações.
const registrationsByClient = new WindowLimiter(20, 3_600_000);
const invalidRegistrationsByClient = new WindowLimiter(30, 3_600_000);
const registrationsTotal = new WindowLimiter(300, 3_600_000);
let registrationsRunning = 0;
const registrationAuditPath = "/run/acs-state/registration-audit.ndjson";
/** Trilha do cadastro para o suporte: só horário, resultado e CPF mascarado; nunca CPF, e-mail ou senha. */
function auditRegistration(outcome: string, cpf?: string) {
  const entry = { at: new Date().toISOString(), outcome, ...(cpf ? { cpf: maskCpf(cpf) } : {}) };
  return appendFile(registrationAuditPath, JSON.stringify(entry) + "\n", { mode: 0o600 }).catch(() => undefined);
}
const registrationMessage = "Solicitação recebida. Se houver vínculo ativo no PEC para este CPF, a gestão vai confirmar sua identidade e ativar a conta. Você poderá entrar com este e-mail e esta senha depois da ativação; enviar de novo não altera a primeira solicitação. Se a conta não for ativada, procure a gestão da sua unidade.";
app.post("/api/local/auth/register", express.json({ limit: "4kb" }), async (req, res) => {
  if (!sameOrigin(req) || !req.is("application/json")) {
    res.status(403).json({ message: "Abra o formulário pelo endereço oficial do SUS Analytics Web." }); return;
  }
  const now = Date.now();
  const client = clientKey(req);
  const input = registrationSchema.safeParse(req.body);
  if (!input.success) {
    const wait = invalidRegistrationsByClient.blockedFor(client, now);
    if (wait) { res.set("Retry-After", String(wait)); res.status(429).json({ message: "Aguarde para tentar criar sua conta novamente." }); return; }
    invalidRegistrationsByClient.hit(client, now);
    const fields = input.error.issues.map(issue => String(issue.path[0] ?? ""));
    res.status(400).json({ message: fields.includes("cpf") ? "Confira o CPF: os dígitos não conferem."
      : fields.includes("email") ? "Confira o e-mail informado."
        : fields.includes("password") ? "A senha precisa ter de 12 a 128 caracteres."
          : "Confira o CPF, e-mail e a senha de pelo menos 12 caracteres." });
    return;
  }
  const wait = Math.max(registrationsByClient.blockedFor(client, now), registrationsTotal.blockedFor("total", now));
  if (wait || registrationsRunning >= 4) {
    res.set("Retry-After", String(wait || 5));
    res.status(429).json({ message: "Muitas solicitações agora. Aguarde alguns minutos e tente novamente." }); return;
  }
  registrationsByClient.hit(client, now);
  registrationsTotal.hit("total", now);
  registrationsRunning++;
  try {
    const outcome = await registerPecUser(input.data);
    await auditRegistration(outcome, input.data.cpf);
    // O teto de contas é um estado da instalação, não diz nada sobre o CPF: a pessoa precisa saber que não entrou na fila.
    if (outcome === "limit") { res.status(503).json({ message: "O limite de contas desta instalação foi atingido. Procure a gestão da sua unidade." }); return; }
    res.status(202).json({ message: registrationMessage });
  } catch {
    await auditRegistration("pec-unavailable", input.data.cpf);
    res.status(503).json({ message: "A validação do cadastro está temporariamente indisponível. Tente novamente em alguns minutos." });
  } finally {
    registrationsRunning--;
  }
});

app.use("/api", async (req, res, next) => {
  if (!hasSession(req)) { next(); return; }
  const previous = principal(req)!;
  if (!previous.id) { next(); return; }
  try {
    const session = sessions.get(sessionKey(req)!);
    const stamp = credentialStamp(previous.id);
    if (stamp === null) {
      revokeSession(req);
      res.status(401).json({ message: "Seu acesso precisa de revisão pela gestão." }); return;
    }
    if (session && session.nextStamp === stamp) { session.stamp = stamp; delete session.nextStamp; }
    if (session?.stamp !== stamp) {
      revokeSession(req);
      res.status(401).json({ message: "Sua senha foi alterada. Entre novamente." }); return;
    }
    const current = await refreshLocalPrincipal(previous);
    if (!current) {
      revokeSession(req);
      res.status(401).json({ message: "Seu acesso precisa de revisão pela gestão." }); return;
    }
    requestPrincipals.set(req, current);
    if (session) session.principal = current;
    next();
  } catch {
    res.status(503).json({ message: "Não foi possível validar as permissões no PEC." });
  }
});

// Senha temporária: até a pessoa criar a própria senha, a sessão só serve para trocá-la, ler o perfil e sair.
// O estado vem da conta gravada (relida acima a cada requisição), não da sessão: trocar a senha libera na hora.
const passwordChangePaths = /^\/(?:local\/auth\/password|local\/profile|trpc\/auth\.(?:me|logout)(?:,auth\.(?:me|logout))*)$/;
app.use("/api", (req, res, next) => {
  if (!hasSession(req) || !principal(req)?.passwordChangeRequired || passwordChangePaths.test(req.path)) { next(); return; }
  res.status(403).json({ code: "PASSWORD_CHANGE_REQUIRED", message: "Crie sua nova senha para continuar." });
});

const rpc = localRpc;
const authenticated = localAuthenticated;
const localRouter = rpc.router({
  auth: rpc.router({
    me: authenticated.query(({ ctx }): (LocalPrincipal & { loginMethod: "local" }) | null => ({ ...principal(ctx.req)!, loginMethod: "local" as const })),
    logout: authenticated.mutation(({ ctx }) => {
      if (!sameOrigin(ctx.req)) throw new TRPCError({ code: "FORBIDDEN" });
      revokeSession(ctx.req);
      ctx.res.clearCookie(cookieName, cookieOptionsFor(ctx.req));
      return { success: true };
    }),
  }),
  pecAgenda: pecAgendaRouter,
  pecBoundary: pecBoundaryRouter,
});
export type LocalAppRouter = typeof localRouter;
app.use("/api/trpc", createExpressMiddleware({ router: localRouter, createContext: ({ req, res }) => ({
  req, res, sessionValid: hasSession(req), user: principal(req), sameOrigin,
}) }));

app.use("/api", (req, res, next) => {
  if (hasSession(req)) next();
  else res.status(401).json({ message: "Entre com seu e-mail e senha." });
});

app.use("/api", createApiRbacMiddleware(principal));

// Troca da senha temporária: nova senha e confirmação. A sessão já provou a senha temporária no login.
const passwordChangesByUser = new WindowLimiter(10, 10 * 60_000);
app.post("/api/local/auth/password", express.json({ limit: "4kb" }), api(async req => {
  const user = principal(req)!;
  if (!sameOrigin(req) || !req.is("application/json")) throw new TRPCError({ code: "FORBIDDEN", message: "Abra a troca de senha pelo endereço oficial." });
  if (!user.id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A senha do superadmin é definida na instalação." });
  const now = Date.now();
  if (passwordChangesByUser.blockedFor(user.id, now)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Aguarde alguns minutos para tentar de novo." });
  passwordChangesByUser.hit(user.id, now);
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
  const confirmPassword = typeof req.body?.confirmPassword === "string" ? req.body.confirmPassword : "";
  if (newPassword !== confirmPassword) throw new TRPCError({ code: "BAD_REQUEST", message: "A confirmação não confere com a nova senha." });
  const key = sessionKey(req)!;
  const { stamp } = await replaceTemporaryPassword(user.id, newPassword, sessions.get(key)?.stamp, next => {
    const own = sessions.get(key);
    if (own) own.nextStamp = next;
  });
  // A senha nova já está gravada: encerra as outras sessões da conta; esta continua com a marca da senha nova.
  for (const [other, session] of sessions) if (other !== key && session.principal.id === user.id) sessions.delete(other);
  const session = sessions.get(key);
  if (session) { session.stamp = stamp; delete session.nextStamp; }
  await auditAccess(user, "/local/auth/password", user.cnes ?? "", "allowed").catch(() => undefined);
  // Se o PEC oscilar agora, a troca continua valendo: a próxima requisição relê o perfil.
  const updated = await localPrincipalById(user.id).catch(() => undefined);
  if (updated === null) { revokeSession(req); throw new TRPCError({ code: "UNAUTHORIZED", message: "Seu acesso precisa de revisão pela gestão." }); }
  if (session && updated) session.principal = updated;
  return { landing: updated ? landingPath(updated) : "/" };
}));

// Injeção de falhas SÓ no ambiente de teste (SUS_QA_FAULTS=1, definido apenas pelo roteiro de QA): atrasos e falhas
// por rota e uma consulta lenta no PEC, para provar carregamento não bloqueante, isolamento de erro e cancelamento.
if (process.env.SUS_QA_FAULTS === "1") {
  const rules = (raw: string | undefined) => new Map((raw ?? "").split(",").filter(Boolean).map(item => {
    const [path, value] = item.split("="); return [path, Number(value)] as const;
  }));
  const delays = rules(process.env.SUS_QA_DELAY_PATHS);
  const failures = rules(process.env.SUS_QA_FAIL_PATHS);
  console.warn("SUS_QA_FAULTS ativo: atrasos e falhas simulados (apenas para teste).");
  app.use("/api", async (req, res, next) => {
    const wait = delays.get(req.path);
    if (wait) {
      const signal = requestContext.getStore()?.signal;
      await new Promise<void>(resolve => { const timer = setTimeout(resolve, Math.min(wait, 60_000)); signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true }); });
      if (signal?.aborted) return;
    }
    const status = failures.get(req.path);
    if (status) { res.status(status).json({ message: "Falha simulada no teste." }); return; }
    next();
  });
  app.get("/api/local/qa/pg-sleep", api(async req => {
    await queryPEC("SELECT pg_sleep($1)", [Math.min(30, Number(req.query.seconds) || 1)]);
    return { done: true };
  }));
}

app.use("/api/local/workspaces", territoryWorkspaces(sameOrigin, req => principal(req)!));
app.use("/api/local/feedback", feedbackReads(sameOrigin, req => principal(req)!));
mountDedaRoutes(app, principal, sameOrigin);

app.get("/api/local/territorial/avaliacoes", api(async req => {
  const input = cvatPublicRequestSchema.strict().parse(req.query);
  if (!canReadTeamReports(principal(req)!, input)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Selecione uma equipe autorizada para seus relatórios." });
  }
  await requireActiveTeam(input);
  return readAttendanceEvaluations(input, input.month);
}));

app.get("/api/local/indicadores/divergencias", api(async req => {
  const input = indicatorDivergenceRequest.parse(req.query);
  if (!canReadTeamReports(principal(req)!, input)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Selecione uma equipe autorizada para seus relatórios." });
  }
  return loadIndicatorDivergences(input, readIndicatorPanel);
}));

function urgentCareUnits(req: Request) {
  const user = principal(req)!;
  return user.role === "admin" ? null : unitsForResource(user, "/local/reports/upa");
}
app.get("/api/local/upa/unidades", api(req => listUrgentCareUnits(urgentCareUnits(req))));
app.get("/api/local/upa/classificacao", api(req => loadUrgentCare(urgentCareRequest.parse(req.query), urgentCareUnits(req))));

function ceoUnits(req: Request) {
  const user = principal(req)!;
  return user.role === "admin" ? null : unitsForResource(user, "/local/reports/ceo");
}
app.get("/api/local/saude-bucal/ceo/unidades", api(req => listCeoUnits(ceoUnits(req))));
app.get("/api/local/saude-bucal/ceo", api(req => loadCeoProduction(ceoRequest.parse(req.query), ceoUnits(req))));

app.use("/api", async (req, res, next) => {
  const user = principal(req)!;
  const ineParam = typeof req.query.ine === "string" ? req.query.ine : undefined;
  const exportFormat = resolveRequestExportFormat(req.path, req.query.export, req.get("x-export-format"));
  const auditMeta = exportFormat ? { exportFormat } : undefined;
  const shouldAudit = isNominalRoute(req.path) || Boolean(exportFormat && (req.path.startsWith("/local/reports/") || req.path.startsWith("/local/acs/")));
  if (user.role === "admin") {
    try {
      if (shouldAudit) await auditAccess(user, req.path, String(req.query.cnes ?? ""), "allowed", ineParam, auditMeta);
      next();
    } catch { res.status(503).json({ message: "O registro de acesso está indisponível." }); }
    return;
  }
  if (req.path.startsWith("/local/users")) {
    if (hasPermission(user, "admin:users")) { next(); return; }
    // A enfermeira da unidade vê a fila e decide as solicitações da própria unidade; as rotas conferem o escopo.
    if (approvalRoute(req.method, req.path) && approvalScope(user)) { next(); return; }
    // A contagem responde a qualquer sessão (canApprove: false fora do escopo): o menu a consulta para todos.
    if (req.method === "GET" && req.path === "/local/users/pending-count") { next(); return; }
    res.status(403).json({ message: "Esta ação exige permissão administrativa de usuários." }); return;
  }
  if (req.path.startsWith("/local/rbac") || req.path === "/local/feedback-admin/permissions") {
    if (hasPermission(user, "admin:permissions")) { next(); return; }
    res.status(403).json({ message: "Esta ação exige permissão administrativa de permissões." }); return;
  }
  if (req.method !== "GET" || req.path === "/local/settings") {
    res.status(403).json({ message: "Esta ação exige o superadmin." }); return;
  }
  // Auditoria e sincronização não têm recorte de unidade: a permissão administrativa, já conferida no RBAC, basta.
  if (["/local/feedback-admin/audit", "/local/feedback-admin/sync", "/local/feedback-admin/alerts", "/local/feedback-admin/external-systems"].includes(req.path)) { next(); return; }
  // Atualidade dos dados e brasão municipal de leitura: sem dado nominal nem recorte de unidade.
  if (["/local/profile", "/local/directory", "/local/freshness", "/local/branding", "/local/branding/image"].includes(req.path)) { next(); return; }
  const general = ["/local/indicators", "/local/financial-summary", "/local/gamification", "/local/territorial/siaps"].includes(req.path);
  if (user.pecIdentity && general) {
    if (user.generalIndicators) next();
    else res.status(403).json({ message: "Seu perfil no PEC não permite esta consulta." });
    return;
  }
  if (req.path === "/local/acs/directory") {
    if (unitsForResource(user, req.path).length > 0) next();
    else res.status(403).json({ message: "Consulte uma unidade autorizada no seu perfil." });
    return;
  }
  const requested = req.query.cnes;
  const requestedIne = req.query.ine;
  const cnes = typeof requested === "string" ? requested : user.cnes;
  try {
    if (!cnes || (requested !== undefined && typeof requested !== "string") || (requestedIne !== undefined && typeof requestedIne !== "string")) {
      if (shouldAudit) await auditAccess(user, req.path, cnes ?? "", "denied", ineParam, auditMeta);
      res.status(403).json({ message: "Consulte uma unidade autorizada no seu perfil." }); return;
    }
    const scopeDecision = authorizeResourceScope(user, req.path, { cnes, ine: ineParam });
    const isComparativoEquipes = (
      req.path === "/local/reports/comparativo"
      || req.path === "/local/reports/comparativo.csv"
      || ((req.path === "/local/reports/personalizados" || req.path === "/local/reports/personalizados.csv")
        && req.query.source === "indicadores")
    ) && req.query.groupBy === "equipes";
    const comparativoEquipesRestricted = isComparativoEquipes && !ineParam && Boolean(scopeDecision.ine);
    if (!scopeDecision.allowed || comparativoEquipesRestricted) {
      if (shouldAudit) await auditAccess(user, req.path, cnes, "denied", ineParam, auditMeta);
      res.status(403).json({ message: "Selecione uma unidade e equipe autorizadas no seu perfil." }); return;
    }
    const resolvedCnes = scopeDecision.cnes ?? cnes;
    req.query.cnes = resolvedCnes;
    const autoInjectIne = req.path === "/local/acs/timeline" || req.path.startsWith("/local/reports/");
    if (!ineParam && scopeDecision.ine && autoInjectIne) {
      req.query.ine = scopeDecision.ine;
    }
    const effectiveIne = scopeDecision.ine ?? ineParam;
    if (effectiveIne) await requireActiveTeam({ cnes: resolvedCnes, ine: effectiveIne });
    if (shouldAudit) await auditAccess(user, req.path, resolvedCnes, "allowed", effectiveIne, auditMeta);
    next();
  } catch {
    res.status(403).json({ message: "Não foi possível autorizar este recorte." });
  }
});

app.get("/api/local/feedback-admin/audit", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" && !hasPermission(user, "admin:audit")) throw new TRPCError({ code: "FORBIDDEN" });
  return loadFeedbackAudit();
}));
app.get("/api/local/feedback-admin/permissions", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" && !hasPermission(user, "admin:permissions")) throw new TRPCError({ code: "FORBIDDEN" });
  return loadFeedbackPermissions();
}));
app.get("/api/local/feedback-admin/sync", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" && !hasPermission(user, "admin:sync")) throw new TRPCError({ code: "FORBIDDEN" });
  return loadFeedbackSync();
}));
app.get("/api/local/feedback-admin/alerts", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return loadFeedbackAlerts(readCvatComplements().records.size > 0);
}));
app.get("/api/local/feedback-admin/external-systems", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return loadExternalSystemsInventory();
}));
app.get("/api/local/branding", api(async () => getBrandingMeta()));
app.get("/api/local/branding/image", (req, res) => {
  const asset = readBrandingImage();
  if (!asset) { res.status(404).end(); return; }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.type(asset.mimeType).send(asset.buffer);
});
app.post("/api/local/branding", express.raw({ type: "*/*", limit: "1100kb" }), api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" || !sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Envie a imagem raster do brasão." });
  }
  const municipalityName = typeof req.query.municipalityName === "string" ? req.query.municipalityName : null;
  return saveBrandingCrest({ buffer: req.body, municipalityName });
}));
app.delete("/api/local/branding", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" || !sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  return deleteBrandingCrest();
}));
app.get("/api/local/rbac", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" && !hasPermission(user, "admin:permissions")) throw new TRPCError({ code: "FORBIDDEN" });
  return loadRbacPolicy();
}));
app.put("/api/local/rbac/:profileId", express.json({ limit: "32kb" }), api(async req => {
  const user = principal(req)!;
  if ((user.role !== "admin" && !hasPermission(user, "admin:permissions")) || !sameOrigin(req)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  const input = updateRbacProfileSchema.parse(req.body);
  if (!canGrantPermissions(user, input.permissions) || !canAssignProfile(user, String(req.params.profileId))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Só o superadmin concede permissões administrativas, que o seu perfil não tem, ou altera perfis mais amplos que o seu." });
  }
  const result = await updateRbacProfile(String(req.params.profileId), input.permissions).catch(error => {
    throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Perfil RBAC inválido." });
  });
  await auditAccess(user, "/local/rbac/update", "", "allowed");
  return result;
}));
app.post("/api/local/rbac/:profileId/reset", express.json({ limit: "1kb" }), api(async req => {
  const user = principal(req)!;
  if ((user.role !== "admin" && !hasPermission(user, "admin:permissions")) || !sameOrigin(req)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  const profileId = String(req.params.profileId);
  // Restaurar o padrão também concede permissões: vale a mesma anti-escalada da edição.
  if (!canAssignProfile(user, profileId) || !canGrantPermissions(user, isValidRbacProfileId(profileId) ? DEFAULT_RBAC_MATRIX[profileId] : [])) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Só o superadmin restaura perfis com permissões administrativas ou mais amplas que o seu." });
  }
  const result = await resetRbacProfile(profileId).catch(error => {
    throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Perfil RBAC inválido." });
  });
  await auditAccess(user, "/local/rbac/reset", "", "allowed");
  return result;
}));

app.get("/api/local/profile", (req, res) => res.json(principal(req)));

async function readDirectory() {
  const [teams, month] = await Promise.all([listPecTeams(), lastPecMonth()]);
  return { teams, month, currentMonth: currentApsCompetence() };
}

function api(read: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      res.json(await read(req));
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ message: "Confira a unidade, a equipe, a competência e a página selecionadas." });
      } else if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
      } else {
        res.status(503).json({ message: "O PEC local está temporariamente indisponível." });
      }
    }
  };
}

app.get("/api/local/freshness", api(() => loadPecFreshness()));
app.get("/api/local/directory", api(async req => {
  const directory = (await directoryCache.read(currentApsCompetence(), readDirectory)).value;
  const cnes = principal(req)?.cnes;
  const user = principal(req)!;
  const nominalCnes = user.role === "admin" ? null : user.nominalCnes ?? (cnes ? [cnes] : []);
  if (req.query.view === "avaliacoes" || req.query.view === "divergencias") {
    const teams = directory.teams.filter(team => canReadTeamReports(user, team) &&
      (req.query.view !== "divergencias" || team.typeCode === "71"));
    return { ...directory, teams };
  }
  // Telas recortadas por um recurso de lotação próprio (relatórios, qualidade, vigilância) recebem só essas unidades e equipes autorizadas.
  const resourcePath = req.query.view === "reports" ? "/local/reports/producao" : req.query.view === "quality" ? "/local/quality"
    : req.query.view === "vigilance" ? "/local/vigilance" : null;
  if (resourcePath && user.role !== "admin") {
    return {
      ...directory,
      teams: directory.teams.filter(team => authorizeResourceScope(user, resourcePath, { cnes: team.cnes, ine: team.ine }).allowed),
      nominalCnes,
    };
  }
  if (req.query.view === "agenda") {
    return { ...directory, teams: user.role === "admin" ? directory.teams :
      user.pecIdentity && hasPermission(user, "page:eventos-visita")
        ? directory.teams.filter(team => authorizeResourceScope(user, "/local/acs/active-search", team).allowed)
        : [], nominalCnes };
  }
  const visible = user.pecIdentity && user.generalIndicators && req.query.view !== "nominal" || user.role === "admin"
    ? directory.teams
    : directory.teams.filter(team => authorizeResourceScope(user, "/local/contributions", { cnes: team.cnes, ine: team.ine }).allowed);
  return { ...directory, teams: visible, nominalCnes };
}));
app.get("/api/local/users", api(async req => {
  const user = principal(req)!;
  if (user.role !== "admin" && !hasPermission(user, "admin:users")) throw new TRPCError({ code: "FORBIDDEN" });
  // A gestão de uma unidade vê as contas que tocam suas unidades; a administração vê o município.
  return (await listLocalUsers()).filter(account => mayListAccount(user, account.units))
    .map(account => ({ ...account, canManage: mayManageAccount(user, account.units) }));
}));
/** Fila de aprovação e decisões: GET da fila e da contagem; POST de ativação e recusa de uma solicitação. */
function approvalRoute(method: string, path: string) {
  if (method === "GET") return path === "/local/users/pending" || path === "/local/users/pending-count";
  return method === "POST" && /^\/local\/users\/[0-9a-f-]{36}\/(?:approve|reject)$/.test(path);
}
/** Solicitações que quem pede pode decidir: o município todo para a administração, a própria unidade para os demais. */
function pendingInScope(user: LocalPrincipal) {
  const scope = approvalScope(user);
  if (!scope) return [];
  return listPendingRequests().filter(request => coversAll(scope, request.units)).map(request => {
    const canChooseProfile = mayChooseProfile(scope, request.units);
    // Perfis que quem aprova pode conceder (anti-escalada), para a tela só oferecer opções válidas.
    const assignableProfiles = canChooseProfile ? RBAC_PROFILES.map(profile => profile.id).filter(id => canAssignProfile(user, id)) : [];
    return { ...request, canChooseProfile, assignableProfiles };
  });
}
app.get("/api/local/users/pending", api(async req => {
  const user = principal(req)!;
  if (!approvalScope(user)) throw new TRPCError({ code: "FORBIDDEN", message: "Seu perfil não aprova cadastros." });
  return pendingInScope(user);
}));
app.get("/api/local/users/pending-count", api(async req => {
  const user = principal(req)!;
  const scope = approvalScope(user);
  return { pending: scope ? (scope.all ? countPendingUsers() : pendingInScope(user).length) : 0, canApprove: Boolean(scope) };
}));
/**
 * Confere se quem decide alcança a solicitação e devolve o perfil a gravar. Fora do escopo, registra a recusa na
 * trilha e responde 403. A administração escolhe o perfil (com a anti-escalada); a enfermeira só confirma o
 * perfil proposto pelo PEC, nunca um perfil administrativo.
 */
function scopeFor(user: LocalPrincipal, request: PendingRequest, action: string) {
  const scope = approvalScope(user);
  if (!scope || !coversAll(scope, request.units)) {
    void auditAccess(user, action, request.units.find(unit => !scope || scope.all || !scope.units.includes(unit)) ?? request.units[0] ?? "", "denied").catch(() => undefined);
    throw new TRPCError({ code: "FORBIDDEN", message: "Você só decide solicitações de profissionais lotados apenas nas unidades sob sua responsabilidade. As demais ficam com a administração municipal." });
  }
  return scope;
}
function decideRequest(user: LocalPrincipal, request: PendingRequest, requested: string | undefined, action: string) {
  const scope = scopeFor(user, request, action);
  if (mayChooseProfile(scope, request.units)) {
    const profileId = requested ?? request.storedProfileId ?? "";
    if (profileId) assertCanAssign(user, profileId);
    return profileId;
  }
  if (requested !== undefined && requested !== request.storedProfileId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "A enfermeira confirma o perfil proposto pelo PEC. Para outro perfil, procure a administração." });
  }
  if (!nurseMayConfirm(request.storedProfileId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Este cadastro precisa de um perfil definido pela administração." });
  }
  return request.storedProfileId!;
}
/** Quem não é superadmin não altera, desativa nem apaga uma conta com permissões que ele não tem. */
function assertCanManage(actor: LocalPrincipal, targetId: string) {
  if (actor.role === "admin") return;
  const target = storedUserPermissions(targetId);
  if (target && !canGrantPermissions(actor, target)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Esta conta tem permissões que o seu perfil não pode administrar." });
  }
}
function assertCanAssign(actor: LocalPrincipal, profileId: string | undefined) {
  if (profileId !== undefined && !canAssignProfile(actor, profileId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Seu perfil não pode conceder este perfil RBAC." });
  }
}
/** Quem não é superadmin só cria ou move contas locais para unidades do seu próprio vínculo. */
function assertOwnUnit(actor: LocalPrincipal, cnes: string | undefined) {
  if (actor.role === "admin" || cnes === undefined) return;
  const units = new Set([...(actor.pecIdentity?.assignments.map(item => item.cnes) ?? []), ...(actor.cnes ? [actor.cnes] : [])]);
  if (!units.has(cnes)) throw new TRPCError({ code: "FORBIDDEN", message: "Escolha uma unidade do seu próprio vínculo." });
}
/** Editar, redefinir senha ou excluir: só contas cujas unidades estão sob a gestão de quem pede (a administração, todas). */
async function assertCanManageUnits(actor: LocalPrincipal, targetId: string, action: string) {
  const target = await accountUnits(targetId);
  if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
  if (actor.role === "admin" || mayManageAccount(actor, target.units)) return target;
  void auditAccess(actor, action, target.units[0] ?? "", "denied").catch(() => undefined);
  throw new TRPCError({ code: "FORBIDDEN", message: "Esta conta tem lotação fora das unidades sob sua gestão. Procure a administração municipal." });
}
/** Troca de senha ou de perfil encerra as sessões abertas da conta. */
function revokeUserSessions(id: string) {
  for (const [key, session] of sessions) if (session.principal.id === id) sessions.delete(key);
}
app.post("/api/local/users", express.json({ limit: "4kb" }), api(async req => {
  const user = principal(req)!;
  if ((user.role !== "admin" && !hasPermission(user, "admin:users")) || !sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  const input = createUserSchema.parse(req.body);
  if (user.role !== "admin" && !input.rbacProfileId) throw new TRPCError({ code: "BAD_REQUEST", message: "Escolha o perfil RBAC da conta." });
  assertCanAssign(user, input.rbacProfileId);
  assertOwnUnit(user, input.cnes);
  if (await verifyOperator(operator, input)) throw new TRPCError({ code: "CONFLICT" });
  const created = await createLocalUser(input);
  await auditAccess(user, "/local/users/create", created.cnes ?? "", "allowed");
  return created;
}));
app.patch("/api/local/users/:id", express.json({ limit: "4kb" }), api(async req => {
  const user = principal(req)!;
  if ((user.role !== "admin" && !hasPermission(user, "admin:users")) || !sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  const input = updateUserSchema.parse(req.body);
  const id = String(req.params.id);
  // Revisão lida antes das conferências: a gravação só acontece se a conta ainda for a mesma que foi autorizada.
  const revision = accountRevision(id) ?? undefined;
  await assertCanManageUnits(user, id, "/local/users/update");
  assertCanManage(user, id);
  // O perfil que vai valer depois da edição (inclusive o inferido pela nova profissão) também passa pela anti-escalada.
  assertCanAssign(user, effectiveProfileAfterUpdate(id, input) ?? undefined);
  assertOwnUnit(user, input.cnes);
  const updated = await updateLocalUser(id, input, revision);
  if ((input.password && input.password.length > 0) || input.rbacProfileId !== undefined || input.profession !== undefined) revokeUserSessions(id);
  await auditAccess(user, "/local/users/update", updated.cnes ?? "", "allowed");
  return updated;
}));
app.delete("/api/local/users/:id", express.json({ limit: "1kb" }), api(async req => {
  const user = principal(req)!;
  if ((user.role !== "admin" && !hasPermission(user, "admin:users")) || !sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  const id = String(req.params.id);
  const revision = accountRevision(id) ?? undefined;
  const target = await assertCanManageUnits(user, id, "/local/users/delete");
  assertCanManage(user, id);
  // Excluir uma solicitação pendente é recusá-la: passa pela mesma regra de escopo da recusa e fica registrado assim.
  if (target.status === "pending") {
    const rejected = await rejectPecUser(id, request => { scopeFor(user, request, "/local/users/reject"); });
    await auditAccess(user, "/local/users/reject", rejected.cnes ?? "", "allowed");
    return { deleted: true };
  }
  const deleted = await deleteLocalUser(id, revision);
  await auditAccess(user, "/local/users/delete", deleted.cnes ?? "", "allowed");
  return { deleted: true };
}));

app.post("/api/local/users/:id/approve", express.json({ limit: "1kb" }), api(async req => {
  const user = principal(req)!;
  if (!approvalScope(user) || !sameOrigin(req) || req.body?.identityConfirmed !== true) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Confirme a identidade do solicitante antes da ativação." });
  }
  const requested = typeof req.body?.rbacProfileId === "string" && req.body.rbacProfileId ? req.body.rbacProfileId : undefined;
  const approved = await approvePecUser(String(req.params.id), user.id ?? "superadmin",
    request => decideRequest(user, request, requested, "/local/users/approve"));
  await auditAccess(user, "/local/users/approve", approved.cnes ?? "", "allowed");
  return { activated: true };
}));
app.post("/api/local/users/:id/reject", express.json({ limit: "1kb" }), api(async req => {
  const user = principal(req)!;
  if (!sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN" });
  const rejected = await rejectPecUser(String(req.params.id), request => { scopeFor(user, request, "/local/users/reject"); });
  await auditAccess(user, "/local/users/reject", rejected.cnes ?? "", "allowed");
  return { rejected: true };
}));

async function readIndicatorPanel(input: Parameters<typeof loadIndicators>[0]) {
  const complements = readCvatComplements();
  const key = JSON.stringify([
    localRuleVersion, complements.revision, currentApsCompetence(), input.cnes, input.ine, input.month,
    input.codes ? [...new Set(input.codes)].sort() : null,
  ]);
  const { status, value } = await panelCache.read(key, () => loadIndicators(input, complements), data =>
    !data.indicators.some(indicator => indicator.history.some(month => month.status === "API_UNAVAILABLE")),
  );
  return { ...value, cache: { status, ttlSeconds: cacheSeconds } };
}

app.get("/api/local/indicators", api(async req => {
  const codes = typeof req.query.code === "string" ? [req.query.code] : req.query.code;
  return readIndicatorPanel(indicatorRequestSchema.parse({ ...req.query, codes }));
}));
app.get("/api/local/financial-summary", api(async req => {
  const codes = typeof req.query.code === "string" ? [req.query.code] : req.query.code;
  const parsed = indicatorRequestSchema.parse({ ...req.query, codes });
  const panel = await readIndicatorPanel(parsed);
  const indicators = panel.indicators.map(metric => {
    const row = metric.history.find(item => item.referenceMonth === panel.scope.referenceMonth);
    return {
      code: metric.code,
      name: INDICATOR_NAMES[metric.code],
      status: row?.status ?? "UNAVAILABLE",
      value: row && "value" in row ? row.value : null,
      concept: row && "concept" in row ? row.concept : null,
    };
  });
  return {
    scope: panel.scope,
    sourceThrough: panel.sourceThrough,
    ...buildFinancialSummary({
      indicators,
      hasSiapsComplements: readCvatComplements().records.size > 0,
    }),
  };
}));

app.get("/api/local/roster", api(req => loadRoster(rosterRequestSchema.parse(req.query))));
app.get("/api/local/contributions", api(req => loadContributions(contributionRequestSchema.parse(req.query), principal(req))));
app.get("/api/local/contributions/detail", api(req => loadContributionDetail(contributionDetailRequestSchema.parse(req.query))));
app.use("/api/local/acs", acsRouter(sameOrigin, req => { const user = principal(req)!; return user.role === "admin" ? null : unitsForResource(user, "/local/acs/directory"); }, req => principal(req)));
mountReportRoutes(app);
app.get("/api/local/territory", api(req => loadTerritory(territoryRequestSchema.parse(req.query))));
app.get("/api/local/quality", api(req => loadQuality(qualityRequestSchema.parse(req.query))));
app.get("/api/local/quality-list", api(req => loadQualityList(qualityListRequestSchema.parse(req.query))));
app.get("/api/local/vigilance", api(req => loadVigilance(vigilanceRequestSchema.parse(req.query))));
app.get("/api/local/womens-health", api(req => loadWomensHealth(womensHealthRequestSchema.parse(req.query))));
app.get("/api/local/gamification", api(req => loadGamification(gamificationRequestSchema.parse(req.query))));
app.get("/api/local/settings", api(loadLocalSettings));
app.get("/api/local/territorial/siaps", api(req => loadCvatPublic(cvatPublicRequestSchema.parse(req.query))));

function importTerritorialFile(importFile: (contents: Buffer) => unknown) {
  return api(async req => {
    if (!sameOrigin(req)) throw new TRPCError({ code: "FORBIDDEN", message: "Abra a página de importação para enviar o arquivo." });
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione o arquivo a importar." });
    }
    return importFile(req.body);
  });
}

app.post("/api/local/territorial/siaps", express.raw({ type: "text/csv", limit: CVAT_FILE_LIMIT }), importTerritorialFile(importPublicCvatCsv));
app.post("/api/local/territorial/complements", express.raw({ type: "application/json", limit: CVAT_FILE_LIMIT }), importTerritorialFile(importCvatComplements));
app.post("/api/local/territorial/quality-results", express.raw({ type: "application/json", limit: CVAT_FILE_LIMIT }), importTerritorialFile(importSiapsQualityResults));
app.use("/api", (_req, res) => res.status(404).json({ message: "Recurso indisponível no perfil local." }));
app.use("/assets", express.static(`${webRoot}/assets`, { immutable: true, maxAge: "1y", fallthrough: false }));
app.get("*", (req, res) => {
  if (hasSession(req)) res.sendFile(`${webRoot}/index.html`);
  else res.redirect(302, `/login?next=${encodeURIComponent(localReturnPath(req.originalUrl))}`);
});

// Keep errors in the response contract and inspect readiness without writing request logs.
app.use((error: { status?: number }, _req: Request, res: Response, _next: express.NextFunction) => {
  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ message: "O formulário de login é inválido." });
    return;
  }
  res.status(404).end();
});

const server = app.listen(port, "0.0.0.0");
function shutdown() {
  server.close(() => {
    void closePec().then(() => process.exit(0), () => process.exit(1));
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
