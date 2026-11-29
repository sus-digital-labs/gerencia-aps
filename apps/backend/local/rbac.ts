import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { z } from "zod";
import {
  ALL_RBAC_PERMISSION_KEYS,
  DEFAULT_RBAC_MATRIX,
  RBAC_CATEGORIES,
  RBAC_PROFILES,
  getRbacProfileLabel,
  inferRbacProfileId,
  isValidPermissionKey,
  isValidRbacProfileId,
  type RbacProfileId,
} from "@shared/rbac";
import type { PecIdentity } from "./pec-identity";

const rbacPath = "/run/acs-state/rbac-policy.json";

const rbacPolicySchema = z.object({
  updatedAt: z.string().optional(),
  matrix: z.record(z.string(), z.array(z.string())).default({}),
});

type StoredPolicy = z.infer<typeof rbacPolicySchema>;

function readStoredPolicy(): StoredPolicy {
  if (!existsSync(rbacPath)) return { matrix: {} };
  try {
    return rbacPolicySchema.parse(JSON.parse(readFileSync(rbacPath, "utf8")));
  } catch {
    return { matrix: {} };
  }
}

async function writeStoredPolicy(policy: StoredPolicy) {
  const tmp = `${rbacPath}.${randomBytes(8).toString("hex")}`;
  try {
    await writeFile(tmp, JSON.stringify(policy, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    await rename(tmp, rbacPath);
  } finally {
    await unlink(tmp).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

let rbacQueue: Promise<unknown> = Promise.resolve();
function mutateRbac<T>(fn: (policy: StoredPolicy) => Promise<T>): Promise<T> {
  const next = rbacQueue.then(() => fn(readStoredPolicy()));
  rbacQueue = next.catch(() => undefined);
  return next;
}

export function getRbacMatrix(): Record<RbacProfileId, string[]> {
  const stored = readStoredPolicy();
  const result = {} as Record<RbacProfileId, string[]>;
  for (const profile of RBAC_PROFILES) {
    const custom = stored.matrix[profile.id];
    if (Array.isArray(custom)) {
      result[profile.id] = [...new Set(custom.filter(isValidPermissionKey))];
    } else {
      result[profile.id] = [...DEFAULT_RBAC_MATRIX[profile.id]];
    }
  }
  return result;
}

export async function loadRbacPolicy() {
  const stored = readStoredPolicy();
  return {
    profiles: RBAC_PROFILES,
    categories: RBAC_CATEGORIES,
    matrix: getRbacMatrix(),
    updatedAt: stored.updatedAt ?? null,
  };
}

export const updateRbacProfileSchema = z.strictObject({
  permissions: z.array(z.string().min(1).max(120)).max(500),
});

export async function updateRbacProfile(profileId: string, permissions: string[]) {
  if (!isValidRbacProfileId(profileId)) {
    throw new Error("Perfil RBAC inválido.");
  }
  const normalized = [...new Set(permissions.filter(isValidPermissionKey))];
  return mutateRbac(async policy => {
    const updatedAt = new Date().toISOString();
    policy.matrix[profileId] = normalized;
    policy.updatedAt = updatedAt;
    await writeStoredPolicy(policy);
    return { profileId, permissions: normalized, updatedAt };
  });
}

export async function resetRbacProfile(profileId: string) {
  if (!isValidRbacProfileId(profileId)) {
    throw new Error("Perfil RBAC inválido.");
  }
  return mutateRbac(async policy => {
    const updatedAt = new Date().toISOString();
    delete policy.matrix[profileId];
    policy.updatedAt = updatedAt;
    await writeStoredPolicy(policy);
    return { profileId, permissions: [...DEFAULT_RBAC_MATRIX[profileId]], updatedAt };
  });
}

export function resolveUserPermissions(input: {
  role: "admin" | "user";
  rbacProfileId?: string;
  profession?: string | null;
  pecIdentity?: PecIdentity;
}): { rbacProfileId: RbacProfileId; rbacProfileLabel: string; permissions: string[] } {
  if (input.role === "admin") {
    return {
      rbacProfileId: "admin_esus_pec",
      rbacProfileLabel: "Superadmin",
      permissions: [...ALL_RBAC_PERMISSION_KEYS],
    };
  }
  const pecProfiles = input.pecIdentity?.assignments.flatMap(assignment => assignment.profiles) ?? [];
  const profileId: RbacProfileId =
    input.rbacProfileId && isValidRbacProfileId(input.rbacProfileId)
      ? input.rbacProfileId
      : inferRbacProfileId(input.profession, pecProfiles);
  const matrix = getRbacMatrix();
  return {
    rbacProfileId: profileId,
    rbacProfileLabel: getRbacProfileLabel(profileId),
    permissions: matrix[profileId] ?? [],
  };
}

export function hasPermission(
  user: { role: "admin" | "user"; permissions?: string[] } | null | undefined,
  permissionKey: string,
): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permissionKey);
}

/** Chaves que dão poder sobre contas e permissões: só o superadmin as concede. */
const ADMINISTRATIVE_KEYS = ["admin:users", "admin:permissions"];
type Actor = { role: "admin" | "user"; permissions?: string[] };
/**
 * Anti-escalada: quem não é superadmin só concede um conjunto de permissões contido no seu e sem as chaves
 * administrativas. Vale para atribuir perfil (ativação, criação, edição) e para editar a matriz.
 */
export function canGrantPermissions(actor: Actor, permissions: readonly string[]) {
  if (actor.role === "admin") return true;
  const owned = new Set(actor.permissions ?? []);
  return permissions.every(key => owned.has(key) && !ADMINISTRATIVE_KEYS.includes(key));
}
export function canAssignProfile(actor: Actor, profileId: string) {
  if (actor.role === "admin") return true;
  if (!isValidRbacProfileId(profileId)) return false;
  return canGrantPermissions(actor, getRbacMatrix()[profileId] ?? []);
}
