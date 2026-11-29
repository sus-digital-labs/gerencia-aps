import { satisfies, type AccessSubject, type Requirement } from "@shared/rbac-access";

/** Sem sessão nada é liberado; o superadmin passa por tudo; os demais perfis precisam atender à exigência RBAC. */
export function allows(subject: AccessSubject | null | undefined, requirement: Requirement) {
  if (!subject) return false;
  return subject.role === "admin" || satisfies(subject.permissions, requirement);
}

export function hasPermission(subject: AccessSubject | null | undefined, permission: string) {
  return allows(subject, [[permission]]);
}

/** Lista de permissões da sessão, ou null enquanto ela não estiver carregada. */
export function permissionsOf(subject: AccessSubject | null | undefined): readonly string[] | null {
  return subject && Array.isArray(subject.permissions) ? subject.permissions : null;
}
