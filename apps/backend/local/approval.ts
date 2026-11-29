import { MANUAL_ONLY_PROFILES, type RbacProfileId } from "@shared/rbac";
import type { PecIdentity } from "./pec-identity";
import { hasPermission } from "./rbac";

/** CBO da família 2235 (enfermeiro, enfermeiro da ESF etc.): a enfermeira responde pela unidade. */
export function isNurseCbo(cbo: string | null | undefined) {
  return /^2235/.test((cbo ?? "").replace(/\D/g, ""));
}

type Approver = {
  role: "admin" | "user"; permissions?: string[]; rbacProfileId?: RbacProfileId;
  cnes?: string | null; pecIdentity?: PecIdentity;
};

/**
 * Quem pode aprovar cadastros e em que unidades. Nega por padrão.
 * - Superadmin e Administrador e-SUS PEC com gestão de usuários: qualquer solicitação do município.
 * - Gestão de usuários com outro perfil (gerência/coordenação): as unidades do próprio vínculo, escolhendo o perfil.
 * - Enfermeira ativa no PEC (CBO 2235*): as unidades em que está lotada como enfermeira, com o perfil proposto pelo PEC.
 * O vínculo vem do PEC a cada requisição, então uma transferência ou desligamento muda o escopo na hora.
 */
export type ApprovalScope =
  | { all: true; chooseProfile: true }
  | { all: false; units: string[]; managerUnits: string[]; nurseUnits: string[] };

export function approvalScope(actor: Approver | null | undefined): ApprovalScope | null {
  if (!actor) return null;
  if (actor.role === "admin") return { all: true, chooseProfile: true };
  const manages = hasPermission(actor, "admin:users");
  if (manages && actor.rbacProfileId === "admin_esus_pec") return { all: true, chooseProfile: true };
  const ownUnits = [...new Set([...(actor.pecIdentity?.assignments.map(item => item.cnes) ?? []), ...(actor.cnes ? [actor.cnes] : [])])];
  const managerUnits = manages ? ownUnits : [];
  const nurseUnits = [...new Set(actor.pecIdentity?.assignments.filter(item => isNurseCbo(item.cbo)).map(item => item.cnes) ?? [])];
  const units = [...new Set([...managerUnits, ...nurseUnits])];
  return units.length ? { all: false, units, managerUnits, nurseUnits } : null;
}

/** Unidades de uma solicitação: as lotações de hoje no PEC quando informadas, senão as do cadastro, senão a unidade da conta. */
export function requestUnits(target: { cnes: string; pecSnapshot?: PecIdentity }, identity?: PecIdentity | null) {
  const units = (identity ?? target.pecSnapshot)?.assignments.map(item => item.cnes) ?? [];
  return units.length ? [...new Set(units)] : [target.cnes];
}

/** Unidade em comum, ou null quando nenhuma lotação da solicitação está no escopo. */
export function sharedUnit(scope: ApprovalScope | null, units: readonly string[]) {
  if (!scope) return null;
  if (scope.all) return "";
  return units.find(unit => scope.units.includes(unit)) ?? null;
}

/**
 * A decisão cabe a quem responde por todas as lotações do profissional: a conta ativada recebe o acesso de todas
 * elas no PEC. Quem atua também em unidade fora do escopo fica para a administração municipal.
 */
export function coversAll(scope: ApprovalScope | null, units: readonly string[]) {
  if (!scope) return false;
  if (scope.all) return true;
  return units.length > 0 && units.every(unit => scope.units.includes(unit));
}

/** A gestão escolhe o perfil (com a anti-escalada) quando gere todas as lotações; a enfermeira só confirma o proposto. */
export function mayChooseProfile(scope: ApprovalScope, units: readonly string[]) {
  return scope.all || units.length > 0 && units.every(unit => scope.managerUnits.includes(unit));
}

/**
 * Edição, senha e exclusão de contas: a administração em qualquer unidade; a gestão de usuários de outro perfil só
 * em contas cujas unidades estão todas no próprio vínculo (evita tomar conta de outra unidade trocando e-mail e senha).
 */
export function mayManageAccount(actor: Approver, units: readonly string[]) {
  const scope = approvalScope(actor);
  if (!scope) return false;
  if (scope.all) return true;
  return hasPermission(actor, "admin:users") && units.length > 0 && units.every(unit => scope.managerUnits.includes(unit));
}

/** Contas visíveis na gestão de usuários: a administração vê todas; a gestão de unidade, as que tocam suas unidades. */
export function mayListAccount(actor: Approver, units: readonly string[]) {
  const scope = approvalScope(actor);
  if (!scope) return false;
  if (scope.all) return true;
  return units.some(unit => scope.managerUnits.includes(unit));
}

/** Perfil que a enfermeira pode confirmar: o proposto, desde que não seja administrativo. */
export function nurseMayConfirm(profileId: string | undefined | null) {
  return Boolean(profileId) && !MANUAL_ONLY_PROFILES.includes(profileId as RbacProfileId);
}
