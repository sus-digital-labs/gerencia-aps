import { appendFile } from "node:fs/promises";
import type { NextFunction, Request, Response } from "express";
import type { LocalPrincipal } from "./users";
import { canReadNominal } from "./pec-identity";
import { hasPermission } from "./rbac";
import { apiRequirement, satisfies } from "@shared/rbac-access";
import type { PecTeamScope } from "@shared/pec-scope";

export function canReadTeamReports(user: LocalPrincipal, scope: PecTeamScope) {
  if (user.role === "admin") return true;
  if (!user.pecIdentity) return user.cnes === scope.cnes;
  return user.pecIdentity.assignments.some(assignment => assignment.cnes === scope.cnes &&
    (!assignment.ine || assignment.ine === scope.ine) &&
    assignment.resources.some(resource => resource === "Relatórios" || resource.startsWith("Relatórios/")));
}

/**
 * Caminho da API em forma canônica. O Express casa rotas sem diferenciar maiúsculas e aceita barra final,
 * mas RBAC, escopo e auditoria nominal comparam o caminho exato: /local/Roster ou /local/roster/ chegariam
 * à rota sem permissão nem registro. Só segmentos em minúsculas, dígitos e . _ , - passam; ponto e ponto-ponto,
 * barra dupla, barra final e escapes (%) são recusados antes de qualquer outra camada.
 */
export function canonicalApiPath(path: string) {
  return path === "/" || /^(?:\/[a-z0-9._,-]+)+$/.test(path) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(path);
}
/** O tRPC local (auth.me, auth.logout, inclusive em lote com vírgula) confere os nomes por conta própria. */
export function apiPathAllowed(path: string) {
  return /^\/trpc\/[A-Za-z0-9.,_-]+$/.test(path) || canonicalApiPath(path);
}
export const nominalRoutePaths = ["/local/roster", "/local/contributions", "/local/contributions/detail", "/local/quality-list", "/local/territory", "/local/womens-health", "/local/vigilance", "/local/acs/timeline", "/local/acs/tasks", "/local/acs/active-search"] as const;
const nominalRoutes = new Set<string>(nominalRoutePaths);
export function isNominalRoute(path: string) { return nominalRoutes.has(path); }
export function assignmentAllowsPath(resources: string[], path: string): boolean {
  const has = (prefix: string) => resources.some(resource => resource === prefix || resource.startsWith(prefix + "/"));
  if (path === "/local/roster" || path === "/local/contributions" || path === "/local/contributions/detail") return canReadNominal(resources);
  if (path === "/local/quality" || path === "/local/quality-list") return has("Gestão de cadastros/Visualizar cadastro individual");
  if (path === "/local/territory") return has("Gestão de cadastros/Acompanhamento do território");
  if (path === "/local/womens-health") return has("Acompanhamentos/Condições de saúde") || has("Visualizar prontuário");
  // Vigilância vetorial: contagens das visitas com controle vetorial, os mesmos fatos liberados pela visita domiciliar.
  if (path === "/local/vigilance") return has("Acompanhamentos/Condições de saúde") || has("Visualizar prontuário") || has("Relatórios/Produção/Visita domiciliar");
  if (path.startsWith("/local/acs/")) {
    const reports = has("Relatórios/Produção/Visita domiciliar");
    return reports && (!isNominalRoute(path) || canReadNominal(resources));
  }
  if (path.startsWith("/local/reports/")) return has("Relatórios");
  return false;
}
export function matchingAssignments(user: LocalPrincipal, path: string) {
  if (!user.pecIdentity) return [];
  return user.pecIdentity.assignments.filter(assignment => assignmentAllowsPath(assignment.resources, path));
}
export function unitsForResource(user: LocalPrincipal, path: string): string[] {
  if (!user.pecIdentity) return user.cnes ? [user.cnes] : [];
  return [...new Set(matchingAssignments(user, path).map(assignment => assignment.cnes))];
}
export type ResourceScopeDecision = { allowed: boolean; cnes?: string; ine?: string };
export function authorizeResourceScope(
  user: LocalPrincipal,
  path: string,
  scope: { cnes?: string | null; ine?: string | null },
): ResourceScopeDecision {
  if (user.role === "admin") {
    return {
      allowed: true,
      ...(scope.cnes ? { cnes: scope.cnes } : {}),
      ...(scope.ine ? { ine: scope.ine } : {}),
    };
  }
  if (!user.pecIdentity) {
    if (!user.cnes || scope.cnes !== user.cnes) return { allowed: false };
    return { allowed: true, cnes: user.cnes, ...(scope.ine ? { ine: scope.ine } : {}) };
  }
  if (!scope.cnes) return { allowed: false };
  const unitMatches = matchingAssignments(user, path).filter(assignment => assignment.cnes === scope.cnes);
  if (!unitMatches.length) return { allowed: false };
  if (scope.ine) {
    return unitMatches.some(assignment => !assignment.ine || assignment.ine === scope.ine)
      ? { allowed: true, cnes: scope.cnes, ine: scope.ine }
      : { allowed: false };
  }
  if (unitMatches.some(assignment => !assignment.ine)) {
    return { allowed: true, cnes: scope.cnes };
  }
  const distinctInes = [...new Set(unitMatches.map(assignment => assignment.ine).filter((value): value is string => Boolean(value)))];
  if (distinctInes.length === 1) {
    return { allowed: true, cnes: scope.cnes, ine: distinctInes[0] };
  }
  return { allowed: false };
}
export type AuditExportFormat = "csv" | "xlsx" | "pdf";
export function exportFormatFromHeader(raw: string | undefined): "csv" | undefined {
  if (!raw) return undefined;
  return raw.split(",").some(item => item.trim().toLowerCase() === "csv") ? "csv" : undefined;
}
function hasCsvQueryValue(queryExport: unknown): boolean {
  const values = Array.isArray(queryExport) ? queryExport : queryExport === undefined ? [] : [queryExport];
  return values.some(item => typeof item === "string" && item.trim().toLowerCase() === "csv");
}
export function resolveRequestExportFormat(
  path: string,
  queryExport: unknown,
  headerValue: string | undefined,
): "csv" | undefined {
  const fromHeader = exportFormatFromHeader(headerValue);
  if (fromHeader) return fromHeader;
  if (isNominalRoute(path) && hasCsvQueryValue(queryExport)) return "csv";
  if (path.startsWith("/local/reports/") && path.endsWith(".csv")) return "csv";
  return undefined;
}
export function buildAuditEntry(
  user: LocalPrincipal,
  path: string,
  cnes: string,
  result: "allowed" | "denied",
  ine?: string,
  meta?: { exportFormat?: AuditExportFormat },
) {
  const validIne = ine && /^\d{10}$/.test(ine) ? ine : undefined;
  return {
    at: new Date().toISOString(),
    actor: user.id ?? "superadmin",
    role: user.role,
    resource: path,
    cnes: /^\d{7}$/.test(cnes) ? cnes : null,
    ...(validIne ? { ine: validIne } : {}),
    ...(meta?.exportFormat ? { export: meta.exportFormat } : {}),
    result,
  };
}
export async function auditAccess(
  user: LocalPrincipal,
  path: string,
  cnes: string,
  result: "allowed" | "denied",
  ine?: string,
  meta?: { exportFormat?: AuditExportFormat },
) {
  await appendFile("/run/acs-state/access-audit.ndjson", JSON.stringify(buildAuditEntry(user, path, cnes, result, ine, meta)) + "\n", { mode: 0o600 });
}

export function createApiRbacMiddleware(
  getPrincipal: (req: Request) => LocalPrincipal | undefined,
  writeAudit: typeof auditAccess = auditAccess,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user = getPrincipal(req);
    if (!user || user.role === "admin") { next(); return; }
    // Exigência por rota e parâmetros (códigos de indicador, tipo de relatório, CSV), a mesma que a interface usa.
    const required = apiRequirement(req.path, req.query as Record<string, unknown>);
    const ineParam = typeof req.query.ine === "string" ? req.query.ine : undefined;
    const exportFormat = resolveRequestExportFormat(req.path, req.query.export, req.get("x-export-format"));
    const auditMeta = exportFormat ? { exportFormat } : undefined;
    if (required && !satisfies(user.permissions, required)) {
      await writeAudit(user, req.path, String(req.query.cnes ?? user.cnes ?? ""), "denied", ineParam, auditMeta).catch(() => undefined);
      res.status(403).json({ message: "Seu perfil RBAC não possui permissão para este recurso." });
      return;
    }
    if (exportFormat === "csv" && !hasPermission(user, "feature:reports-export")) {
      await writeAudit(user, req.path, String(req.query.cnes ?? user.cnes ?? ""), "denied", ineParam, auditMeta).catch(() => undefined);
      res.status(403).json({ message: "Seu perfil RBAC não possui permissão para exportar listas nominais." });
      return;
    }
    next();
  };
}

const localHostPattern = /^(localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/;
const allowedHostPattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/;

export function parseAllowedHosts(raw?: string): Set<string> {
  const hosts = new Set<string>();
  if (!raw) return hosts;
  for (const item of raw.split(",")) {
    const candidate = item.trim().toLowerCase();
    if (candidate && allowedHostPattern.test(candidate)) hosts.add(candidate);
  }
  return hosts;
}

export function isLocalHost(host: string): boolean {
  return localHostPattern.test(host);
}

export function isAllowedHost(host: string, allowedProxyHosts: ReadonlySet<string>): boolean {
  return isLocalHost(host) || allowedProxyHosts.has(host.toLowerCase());
}

export function requestScheme(
  host: string,
  forwardedProto: string | undefined,
  allowedProxyHosts: ReadonlySet<string>,
): "http" | "https" {
  if (isLocalHost(host) || !allowedProxyHosts.has(host.toLowerCase())) return "http";
  const proto = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  return proto === "https" ? "https" : "http";
}

export function matchesSameOrigin(
  origin: string | undefined,
  host: string | undefined,
  forwardedProto: string | undefined,
  allowedProxyHosts: ReadonlySet<string>,
): boolean {
  if (!host || !origin || !isAllowedHost(host, allowedProxyHosts)) return false;
  return origin === `${requestScheme(host, forwardedProto, allowedProxyHosts)}://${host}`;
}
