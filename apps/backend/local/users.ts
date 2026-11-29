import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { cnesSchema } from "@shared/pec-scope";
import { ALL_RBAC_PERMISSION_KEYS, inferRbacProfileId, inferRegistrationRbacProfileId, isValidRbacProfileId, type RbacProfileId } from "@shared/rbac";
import { verifyOperator, createOperatorVerifier } from "./operator-auth";
import { listPecTeams } from "./pec-directory";
import { canReadIndicators, lookupPecIdentity, nominalUnits, normalizeCpf, validCpf, type PecIdentity } from "./pec-identity";
import { resolveUserPermissions } from "./rbac";

const verifierSchema = z.object({ version: z.literal(1), salt: z.string().regex(/^[0-9a-f]{64}$/), digest: z.string().regex(/^[0-9a-f]{64}$/) });
const identitySchema = z.object({
  professionalId: z.string(), name: z.string(), assignments: z.array(z.object({
    cnes: z.string(), unit: z.string(), ine: z.string().nullable(), cbo: z.string().nullable(),
    profession: z.string().nullable(), profiles: z.array(z.string()), resources: z.array(z.string()),
  })),
});
const userSchema = z.object({
  id: z.string().uuid(), name: z.string().min(1).max(255),
  email: z.string().email().max(254), profession: z.string().min(1).max(255),
  cnes: cnesSchema, verifier: verifierSchema,
  status: z.enum(["pending", "active", "inactive"]).default("active"),
  rbacProfileId: z.string().optional(),
  cpfMasked: z.string().max(18).optional(),
  phone: z.string().max(30).optional(),
  notifyWhatsApp: z.boolean().optional(),
  pecProfessionalId: z.string().regex(/^[1-9]\d*$/).optional(),
  pecSnapshot: identitySchema.optional(),
  createdAt: z.string().optional(), approvedAt: z.string().optional(), updatedAt: z.string().optional(),
  /** Quem ativou a solicitação (id da conta ou "superadmin"). */
  approvedBy: z.string().max(64).optional(),
  /** Senha definida pela gestão: vale só para o próximo acesso, que exige criar uma senha própria. */
  mustChangePassword: z.boolean().optional(),
  temporaryPasswordExpiresAt: z.string().optional(),
  passwordChangedAt: z.string().optional(),
  /**
   * Superadmin nominal: a conta age como o superadmin da instalação (todas as unidades e todos os perfis).
   * Só é concedido pelo servidor (docker/set-superadmin.sh), nunca pela interface nem pela API.
   */
  superadmin: z.boolean().optional(),
});
type LocalUser = z.infer<typeof userSchema>;
export type LocalPrincipal = {
  id?: string; name: string; email: string | null; role: "admin" | "user"; cnes: string | null; profession: string | null;
  rbacProfileId?: RbacProfileId; rbacProfileLabel?: string; permissions?: string[];
  pecIdentity?: PecIdentity; nominalCnes?: string[]; generalIndicators?: boolean;
  /** Entrou com senha temporária: até criar a própria, o servidor só aceita a troca de senha e a saída. */
  passwordChangeRequired?: boolean;
};

/** Validade da senha temporária definida pela gestão. */
export const TEMPORARY_PASSWORD_HOURS = 72;
function temporaryPasswordFields(now = Date.now()) {
  return { mustChangePassword: true, temporaryPasswordExpiresAt: new Date(now + TEMPORARY_PASSWORD_HOURS * 3_600_000).toISOString() };
}
/** Marca de uma credencial (hash do verificador): a sessão guarda a do login e deixa de valer se a senha mudar. */
function stampOf(verifier: { digest: string }) {
  return createHash("sha256").update(verifier.digest).digest("hex").slice(0, 32);
}
function temporaryPasswordExpired(user: LocalUser, now = Date.now()) {
  if (!user.mustChangePassword || !user.temporaryPasswordExpiresAt) return false;
  const deadline = Date.parse(user.temporaryPasswordExpiresAt);
  return !Number.isFinite(deadline) || deadline <= now;
}

const usersPath = "/run/acs-state/users.json";
function readUsers(): LocalUser[] {
  if (!existsSync(usersPath)) return [];
  return z.array(userSchema).max(1000).parse(JSON.parse(readFileSync(usersPath, "utf8")));
}
async function writeUsers(users: LocalUser[]) {
  const tmp = usersPath + "." + randomBytes(8).toString("hex");
  try {
    await writeFile(tmp, JSON.stringify(users) + "\n", { mode: 0o600, flag: "wx" });
    await rename(tmp, usersPath);
  } finally {
    await unlink(tmp).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
}
let pending: Promise<unknown> = Promise.resolve();
function mutateUsers<T>(operation: (users: LocalUser[]) => Promise<T>) {
  const result = pending.then(() => operation(readUsers()));
  pending = result.catch(() => undefined);
  return result;
}

export function maskCpf(raw: string): string {
  const digits = normalizeCpf(raw);
  if (digits.length !== 11) return "***.***.***-**";
  return `***.***.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function principalFor(user: LocalUser): LocalPrincipal {
  const rbac = resolveUserPermissions({
    role: "user",
    rbacProfileId: user.rbacProfileId,
    profession: user.profession,
  });
  return {
    id: user.id, name: user.name, email: user.email, role: "user", cnes: user.cnes, profession: user.profession,
    ...rbac,
    ...(user.mustChangePassword ? { passwordChangeRequired: true } : {}),
  };
}

/** Principal de uma conta superadmin: papel de superadmin, mas com a identidade da pessoa para trilha e sessões. */
function superadminPrincipal(user: LocalUser, name = user.name): LocalPrincipal {
  return {
    id: user.id, name, email: user.email, role: "admin", cnes: user.cnes, profession: user.profession,
    ...resolveUserPermissions({ role: "admin" }),
    ...(user.mustChangePassword ? { passwordChangeRequired: true } : {}),
  };
}

/**
 * Requisições simultâneas da mesma pessoa compartilham uma só consulta de vínculo no PEC (sem cache por tempo: a
 * próxima requisição depois de terminar relê o PEC, então bloqueio ou transferência valem na hora).
 */
const identityInFlight = new Map<string, ReturnType<typeof lookupPecIdentity>>();
function sharedIdentityLookup(professionalId: string) {
  const running = identityInFlight.get(professionalId);
  if (running) return running;
  const lookup = lookupPecIdentity({ professionalId }).finally(() => identityInFlight.delete(professionalId));
  identityInFlight.set(professionalId, lookup);
  return lookup;
}

async function verifiedPrincipal(user: LocalUser): Promise<LocalPrincipal | null> {
  if (user.status !== "active" || temporaryPasswordExpired(user)) return null;
  if (!user.pecProfessionalId) return user.superadmin ? superadminPrincipal(user) : principalFor(user);
  const identity = await sharedIdentityLookup(user.pecProfessionalId);
  if (!identity) return null;
  // O vínculo ativo no PEC continua obrigatório: desligamento ou bloqueio no PEC encerra também o superadmin.
  if (user.superadmin) return superadminPrincipal(user, identity.name);
  const units = nominalUnits(identity);
  const profession = identity.assignments[0].profession;
  const rbac = resolveUserPermissions({
    role: "user",
    rbacProfileId: user.rbacProfileId,
    profession,
    pecIdentity: identity,
  });
  return {
    id: user.id, name: identity.name, email: user.email, role: "user",
    profession,
    cnes: units[0] ?? identity.assignments[0].cnes, nominalCnes: units,
    pecIdentity: identity, generalIndicators: canReadIndicators(identity),
    ...rbac,
    ...(user.mustChangePassword ? { passwordChangeRequired: true } : {}),
  };
}

export async function refreshLocalPrincipal(principal: LocalPrincipal) {
  if (!principal.id) return principal;
  const user = readUsers().find(item => item.id === principal.id);
  return user ? verifiedPrincipal(user) : null;
}

export async function localPrincipalById(id: string): Promise<LocalPrincipal | null> {
  const user = readUsers().find(item => item.id === id);
  return user ? verifiedPrincipal(user) : null;
}

export async function authenticateLocalUser(credentials: { email: string; password: string }) {
  const user = readUsers().find(item => item.email === credentials.email);
  return user && await verifyOperator(user.verifier, credentials) ? verifiedPrincipal(user) : null;
}

/**
 * Login com a situação da conta. Só depois de a senha conferir diz se a conta aguarda ativação ou está inativa:
 * quem não sabe a senha continua recebendo a resposta genérica, sem enumeração de e-mails.
 */
// Verificador fixo para e-mails inexistentes: os dois caminhos custam o mesmo scrypt e o tempo não revela a conta.
let decoyVerifier: Promise<Awaited<ReturnType<typeof createOperatorVerifier>>> | undefined;
export async function authenticateLocalAccount(credentials: { email: string; password: string }):
  Promise<{ principal: LocalPrincipal; stamp: string } | { status: "pending" | "inactive" | "expired" } | null> {
  const user = readUsers().find(item => item.email === credentials.email);
  if (!user) {
    decoyVerifier ??= createOperatorVerifier({ email: "conta-inexistente@local", password: randomBytes(24).toString("hex") });
    await verifyOperator(await decoyVerifier, credentials);
    return null;
  }
  if (!(await verifyOperator(user.verifier, credentials))) return null;
  // Marca da credencial que conferiu, calculada antes das esperas: uma redefinição durante o login não é herdada.
  const stamp = stampOf(user.verifier);
  if (user.status === "pending") return { status: "pending" };
  if (user.status === "active" && temporaryPasswordExpired(user)) return { status: "expired" };
  const principal = await verifiedPrincipal(user);
  if (!principal) return { status: "inactive" };
  // A senha mudou enquanto o login consultava o PEC: a sessão não é criada com a credencial antiga.
  if (credentialStamp(user.id) !== stamp) return null;
  return { principal, stamp };
}

/** Perfil que valerá depois de uma edição: o informado, o gravado ou o inferido pela profissão (nova ou atual). */
export function effectiveProfileAfterUpdate(id: string, input: { rbacProfileId?: string; profession?: string }) {
  const user = readUsers().find(item => item.id === id);
  if (!user) return null;
  return input.rbacProfileId ?? user.rbacProfileId ?? inferRbacProfileId(input.profession ?? user.profession);
}

/** Unidades de uma conta: as lotações no PEC (do cadastro) ou a unidade gravada numa conta local. */
function storedUnits(user: LocalUser) {
  const units = user.pecSnapshot?.assignments.map(item => item.cnes) ?? [];
  return units.length ? [...new Set(units)] : [user.cnes];
}
/** Unidades de uma conta para gerir: o vínculo de hoje no PEC; sem resposta do PEC, as unidades do cadastro. */
export async function accountUnits(id: string) {
  const user = readUsers().find(item => item.id === id);
  if (!user) return null;
  const identity = user.pecProfessionalId ? await lookupPecIdentity({ professionalId: user.pecProfessionalId }).catch(() => null) : null;
  const units = identity?.assignments.length ? [...new Set(identity.assignments.map(item => item.cnes))] : storedUnits(user);
  return { status: user.status, units };
}

/**
 * Marca da credencial atual (hash do verificador). A sessão guarda a marca do login: se a senha mudar por outro
 * caminho (redefinição da gestão, troca em outro aparelho), a sessão antiga deixa de valer.
 */
export function credentialStamp(id: string) {
  const user = readUsers().find(item => item.id === id);
  return user ? stampOf(user.verifier) : null;
}

export function countPendingUsers() {
  return readUsers().filter(user => user.status === "pending").length;
}

/** Permissões atuais de uma conta, para impedir que quem tem menos poder altere quem tem mais. */
export function storedUserPermissions(id: string) {
  const user = readUsers().find(item => item.id === id);
  if (!user) return null;
  // Solicitação sem perfil gravado ainda não tem permissões: a gestão pode recusar ou ativar com um perfil que concede.
  if (user.status === "pending" && !user.rbacProfileId) return [];
  // Superadmin tem as chaves administrativas: só o superadmin altera, desativa ou exclui essa conta.
  if (user.superadmin) return [...ALL_RBAC_PERMISSION_KEYS];
  return resolveUserPermissions({ role: "user", rbacProfileId: user.rbacProfileId, profession: user.profession, pecIdentity: user.pecSnapshot }).permissions;
}

export async function listLocalUsers() {
  return readUsers().map(user => {
    const pecProfiles = user.pecSnapshot?.assignments.flatMap(assignment => assignment.profiles) ?? [];
    const rbac = resolveUserPermissions({
      role: "user",
      rbacProfileId: user.rbacProfileId,
      profession: user.profession,
      pecIdentity: user.pecSnapshot,
    });
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: "user" as const,
      cnes: user.cnes,
      profession: user.profession,
      status: user.status,
      source: user.pecProfessionalId ? ("PEC" as const) : ("LOCAL" as const),
      pecIdentity: user.pecSnapshot ?? null,
      rbacProfileId: rbac.rbacProfileId,
      rbacProfileLabel: user.superadmin ? "Superadmin" : rbac.rbacProfileLabel,
      superadmin: Boolean(user.superadmin),
      /** Perfil gravado na conta; null numa solicitação em que a gestão precisa escolher o perfil. */
      rbacProfileStored: user.rbacProfileId ?? null,
      /** Perfil proposto pela profissão no PEC; null quando a escolha é manual (perfil administrativo ou profissão não reconhecida). */
      rbacProfileProposed: user.pecSnapshot ? inferRegistrationRbacProfileId(user.profession, pecProfiles) : null,
      pecProfiles,
      cpfMasked: user.cpfMasked ?? null,
      phone: user.phone ?? null,
      notifyWhatsApp: Boolean(user.notifyWhatsApp),
      createdAt: user.createdAt ?? null,
      approvedAt: user.approvedAt ?? null,
      updatedAt: user.updatedAt ?? null,
      units: storedUnits(user),
      /** Senha temporária ainda não trocada pelo profissional. */
      mustChangePassword: Boolean(user.mustChangePassword),
      temporaryPasswordExpiresAt: user.mustChangePassword ? user.temporaryPasswordExpiresAt ?? null : null,
    };
  });
}

const emailSchema = z.string().trim().email().max(254).transform(value => value.toLowerCase());
const passwordSchema = z.string().min(12).max(128).regex(/^[^\r\n\0]+$/);
const phoneSchema = z.string().trim().max(30).regex(/^[0-9+\-()\s]*$/);

export const createUserSchema = z.strictObject({
  name: z.string().trim().min(1).max(100), email: emailSchema,
  profession: z.string().trim().min(1).max(100), cnes: cnesSchema, password: passwordSchema,
  rbacProfileId: z.string().optional(),
  cpf: z.string().max(18).optional(),
  phone: phoneSchema.optional(),
  notifyWhatsApp: z.boolean().optional(),
});

export function createLocalUser(input: z.infer<typeof createUserSchema>) {
  return mutateUsers(async users => {
    if (users.length >= 1000) throw new TRPCError({ code: "CONFLICT", message: "Limite de usuários locais atingido." });
    if (users.some(user => user.email === input.email)) throw new TRPCError({ code: "CONFLICT", message: "Este e-mail já está cadastrado." });
    if (!(await listPecTeams()).some(team => team.cnes === input.cnes)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione uma unidade ativa." });
    }
    if (input.rbacProfileId && !isValidRbacProfileId(input.rbacProfileId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Perfil RBAC inválido." });
    }
    let cpfMasked: string | undefined;
    if (input.cpf && normalizeCpf(input.cpf).length > 0) {
      if (!validCpf(input.cpf)) throw new TRPCError({ code: "BAD_REQUEST", message: "CPF inválido." });
      cpfMasked = maskCpf(input.cpf);
    }
    const { password, cpf: _cpf, ...profile } = input;
    const now = new Date().toISOString();
    const user: LocalUser = {
      ...profile,
      id: randomUUID(),
      status: "active",
      cpfMasked,
      phone: input.phone || undefined,
      notifyWhatsApp: Boolean(input.notifyWhatsApp),
      createdAt: now,
      updatedAt: now,
      // A senha inicial é definida pela gestão: vale como temporária até o primeiro acesso.
      ...temporaryPasswordFields(),
      verifier: await createOperatorVerifier({ email: profile.email, password }),
    };
    await writeUsers([...users, user]);
    return principalFor(user);
  });
}

export const updateUserSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  email: emailSchema.optional(),
  profession: z.string().trim().min(1).max(100).optional(),
  cnes: cnesSchema.optional(),
  rbacProfileId: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  password: z.union([z.literal(""), passwordSchema]).optional(),
  phone: phoneSchema.optional(),
  notifyWhatsApp: z.boolean().optional(),
});

/**
 * Revisão de uma conta (situação, perfil, credencial, unidade e e-mail). As rotas conferem permissões fora da fila
 * de gravação; a gravação exige a mesma revisão, então uma ativação ou elevação concorrente não é sobrescrita.
 */
function revisionOf(user: LocalUser) {
  return JSON.stringify([user.status, user.rbacProfileId ?? null, stampOf(user.verifier), user.cnes, user.email]);
}
export function accountRevision(id: string) {
  const user = readUsers().find(item => item.id === id);
  return user ? revisionOf(user) : null;
}
const changedMeanwhile = () => new TRPCError({ code: "CONFLICT", message: "A conta mudou enquanto você editava. Atualize a página e confira antes de salvar." });

export function updateLocalUser(id: string, input: z.infer<typeof updateUserSchema>, expectedRevision?: string) {
  return mutateUsers(async users => {
    const index = users.findIndex(item => item.id === id);
    if (index === -1) throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
    const current = users[index];
    if (expectedRevision !== undefined && revisionOf(current) !== expectedRevision) throw changedMeanwhile();
    // Solicitação pendente só sai da fila por ativação (com confirmação de identidade e escopo) ou recusa.
    if (input.status !== undefined && current.status === "pending") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Solicitações pendentes são ativadas ou recusadas no cartão de aprovação." });
    }
    if (input.cnes && input.cnes !== current.cnes && !(await listPecTeams()).some(team => team.cnes === input.cnes)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione uma unidade ativa." });
    }
    if (input.rbacProfileId !== undefined && !isValidRbacProfileId(input.rbacProfileId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Perfil RBAC inválido." });
    }
    // Numa solicitação, o perfil só é definido na ativação, junto com a confirmação de identidade.
    if (input.rbacProfileId !== undefined && current.status === "pending" && input.rbacProfileId !== current.rbacProfileId) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Defina o perfil da solicitação ao ativar a conta." });
    }
    const email = input.email ?? current.email;
    const newPassword = input.password && input.password.length > 0 ? input.password : "";
    if (email !== current.email) {
      if (users.some(user => user.id !== id && user.email === email)) throw new TRPCError({ code: "CONFLICT", message: "Este e-mail já está cadastrado." });
      // O verificador da senha amarra o e-mail: corrigir o e-mail exige definir uma senha temporária na mesma edição.
      if (!newPassword) throw new TRPCError({ code: "BAD_REQUEST", message: "Ao corrigir o e-mail, defina uma senha temporária para o profissional." });
    }
    const nextVerifier = newPassword ? await createOperatorVerifier({ email, password: newPassword }) : current.verifier;
    // Senha definida pela gestão é temporária; numa solicitação pendente, vale a partir da ativação.
    const passwordState = newPassword ? temporaryPasswordFields() : {};
    const updated: LocalUser = {
      ...current,
      ...passwordState,
      email,
      name: input.name ?? current.name,
      profession: input.profession ?? current.profession,
      cnes: input.cnes ?? current.cnes,
      rbacProfileId: input.rbacProfileId ?? current.rbacProfileId,
      status: input.status ?? current.status,
      phone: input.phone !== undefined ? (input.phone || undefined) : current.phone,
      notifyWhatsApp: input.notifyWhatsApp !== undefined ? input.notifyWhatsApp : current.notifyWhatsApp,
      verifier: nextVerifier,
      updatedAt: new Date().toISOString(),
    };
    const nextUsers = [...users];
    nextUsers[index] = updated;
    await writeUsers(nextUsers);
    const listed = await listLocalUsers();
    return listed.find(item => item.id === id)!;
  });
}

/**
 * Troca da senha temporária pela senha própria. Grava antes de responder e limpa o estado temporário, então os
 * próximos acessos com a senha nova não pedem outra troca, mesmo que a sessão expire ou a pessoa saia logo depois.
 */
export function replaceTemporaryPassword(id: string, newPassword: string, sessionStamp: string | undefined, beforeCommit: (stamp: string) => void = () => undefined) {
  return mutateUsers(async users => {
    const user = users.find(item => item.id === id);
    if (!user || user.status !== "active") throw new TRPCError({ code: "UNAUTHORIZED", message: "Entre novamente para trocar a senha." });
    // Só troca a senha temporária que esta sessão provou no login; uma redefinição posterior da gestão prevalece.
    const current = stampOf(user.verifier);
    if (!sessionStamp || sessionStamp !== current) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sua senha foi redefinida. Entre novamente com a senha mais recente." });
    if (!user.mustChangePassword) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sua senha já foi definida. Entre normalmente." });
    if (temporaryPasswordExpired(user)) throw new TRPCError({ code: "UNAUTHORIZED", message: "A senha temporária expirou. Procure a gestão da sua unidade." });
    const parsed = passwordSchema.safeParse(newPassword);
    if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "A nova senha precisa ter de 12 a 128 caracteres." });
    if (await verifyOperator(user.verifier, { email: user.email, password: parsed.data })) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Crie uma senha diferente da senha temporária." });
    }
    user.verifier = await createOperatorVerifier({ email: user.email, password: parsed.data });
    delete user.mustChangePassword;
    delete user.temporaryPasswordExpiresAt;
    user.passwordChangedAt = new Date().toISOString();
    user.updatedAt = user.passwordChangedAt;
    // A sessão que troca a senha passa a aceitar a marca nova antes da gravação: outra aba ou o polling da mesma
    // sessão não a derrubam no intervalo entre gravar o arquivo e responder.
    const stamp = stampOf(user.verifier);
    beforeCommit(stamp);
    await writeUsers(users);
    return { stamp };
  });
}

export type PendingRequest = { id: string; units: string[]; storedProfileId?: string };

/** Solicitações pendentes com as unidades do cadastro, para a fila filtrada pelo escopo de quem aprova. */
export function listPendingRequests() {
  return readUsers().filter(user => user.status === "pending").map(user => {
    const units = storedUnits(user);
    const pecProfiles = user.pecSnapshot?.assignments.flatMap(item => item.profiles) ?? [];
    return {
      id: user.id, name: user.name, email: user.email, profession: user.profession, cnes: user.cnes, units,
      cpfMasked: user.cpfMasked ?? null, createdAt: user.createdAt ?? null,
      assignments: (user.pecSnapshot?.assignments ?? []).map(item => ({ cnes: item.cnes, unit: item.unit, ine: item.ine, profession: item.profession, profiles: item.profiles })),
      rbacProfileStored: user.rbacProfileId ?? null,
      rbacProfileProposed: user.pecSnapshot ? inferRegistrationRbacProfileId(user.profession, pecProfiles) : null,
    };
  });
}

/** Recusa: só uma solicitação pendente, dentro do escopo de quem decide (conferido pela função recebida). */
export function rejectPecUser(id: string, authorize: (request: PendingRequest) => void) {
  return mutateUsers(async users => {
    const user = users.find(item => item.id === id);
    if (!user || user.status !== "pending") throw new TRPCError({ code: "NOT_FOUND", message: "Solicitação não encontrada. Ela pode já ter sido tratada." });
    // Vínculo de hoje no PEC; se o profissional não tem mais lotação ativa, valem as unidades do cadastro.
    const identity = user.pecProfessionalId ? await lookupPecIdentity({ professionalId: user.pecProfessionalId }).catch(() => null) : null;
    const units = identity ? [...new Set(identity.assignments.map(item => item.cnes))] : storedUnits(user);
    authorize({ id, units, storedProfileId: user.rbacProfileId });
    await writeUsers(users.filter(item => item.id !== id));
    return { cnes: user.cnes };
  });
}

export function deleteLocalUser(id: string, expectedRevision?: string) {
  return mutateUsers(async users => {
    const target = users.find(item => item.id === id);
    if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
    if (expectedRevision !== undefined && revisionOf(target) !== expectedRevision) throw changedMeanwhile();
    await writeUsers(users.filter(item => item.id !== id));
    return { deleted: true, cnes: target.cnes };
  });
}

export const registrationSchema = z.strictObject({
  cpf: z.string().max(18).transform(normalizeCpf).refine(validCpf),
  email: emailSchema, password: passwordSchema,
});
export type RegistrationOutcome = "pending" | "no-link" | "duplicate" | "limit";
export function registerPecUser(input: z.infer<typeof registrationSchema>) {
  return mutateUsers(async (users): Promise<RegistrationOutcome> => {
    // Compute a verifier for every well-formed request, including unmatched CPFs.
    const verifier = await createOperatorVerifier(input);
    const identity = await lookupPecIdentity({ cpf: input.cpf });
    if (!identity) return "no-link";
    if (users.length >= 1000) return "limit";
    if (users.some(user => user.email === input.email || user.pecProfessionalId === identity.professionalId)) return "duplicate";
    const assignment = identity.assignments[0];
    const profession = assignment.profession || assignment.profiles[0] || "Profissional";
    const pecProfiles = identity.assignments.flatMap(item => item.profiles);
    // Perfil administrativo ou profissão não reconhecida ficam sem perfil: a gestão escolhe ao ativar.
    const proposed = inferRegistrationRbacProfileId(profession, pecProfiles);
    const user: LocalUser = {
      id: randomUUID(), name: identity.name, email: input.email, profession,
      cnes: assignment.cnes, verifier, pecSnapshot: identity, status: "pending", pecProfessionalId: identity.professionalId,
      rbacProfileId: proposed ?? undefined,
      cpfMasked: maskCpf(input.cpf),
      createdAt: new Date().toISOString(),
    };
    await writeUsers([...users, user]);
    return "pending";
  });
}
/**
 * Ativação de uma solicitação. O vínculo é relido no PEC antes da decisão, e `authorize` recebe as unidades atuais e
 * devolve o perfil a gravar (ou lança a recusa): assim o escopo de quem aprova vale pelo vínculo de hoje.
 */
export function approvePecUser(id: string, approvedBy: string, authorize: (request: PendingRequest) => string) {
  return mutateUsers(async users => {
    const user = users.find(item => item.id === id && item.pecProfessionalId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Solicitação não encontrada. Ela pode já ter sido tratada." });
    // Ativação é só para solicitações; reativar uma conta inativada é decisão registrada na edição.
    if (user.status !== "pending") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Esta conta não está aguardando ativação." });
    const identity = await lookupPecIdentity({ professionalId: user.pecProfessionalId! });
    if (!identity) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O vínculo do profissional está inativo ou indisponível no PEC." });
    // Só o vínculo de hoje no PEC: a unidade gravada no cadastro pode estar desatualizada depois de uma transferência.
    const profileId = authorize({ id, units: [...new Set(identity.assignments.map(item => item.cnes))], storedProfileId: user.rbacProfileId });
    if (!profileId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Escolha o perfil RBAC antes de ativar a conta." });
    if (!isValidRbacProfileId(profileId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Perfil RBAC inválido." });
    user.rbacProfileId = profileId;
    user.pecSnapshot = identity;
    user.status = "active";
    user.approvedAt = new Date().toISOString();
    user.approvedBy = approvedBy;
    user.updatedAt = user.approvedAt;
    // Senha temporária definida enquanto a solicitação esperava: a validade conta a partir da ativação.
    if (user.mustChangePassword) Object.assign(user, temporaryPasswordFields());
    await writeUsers(users);
    return { cnes: user.cnes };
  });
}
