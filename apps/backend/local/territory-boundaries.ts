import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { pecTeamScopeSchema } from "@shared/pec-scope";
import { boundaryFeatureKey, boundaryProposalSchema, municipalityCode, type BoundaryCollection } from "@shared/territory-boundary";
import { listTerritoryTeams, loadBoundaryReviewData, type TerritoryTeam } from "./territory-boundary-source";
import { createTerritoryStore, TerritorialStoreError } from "./territory-boundary-store";
import { reviewTerritoryBoundary, territoryDigest } from "./territory-boundary-review";
import { auditAccess, authorizeResourceScope } from "./access";
import { hasPermission } from "./rbac";
import { localAuthenticated, localRpc, type LocalTrpcContext } from "./trpc";

const store = createTerritoryStore();
const municipality = z.object({ ibge: municipalityCode });
const version = municipality.extend({ id: z.uuid() });
const dateInBahia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit" });

function requireAdministrator(ctx: LocalTrpcContext, post = false) {
  if (ctx.user?.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "A gestão da malha requer um administrador local." });
  }
  if (post && (ctx.req.method !== "POST" || !ctx.sameOrigin(ctx.req) || !ctx.req.is("application/json"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Origem da solicitação inválida." });
  }
  return ctx.user.id ?? "superadmin";
}

function state<T>(run: () => T) {
  try {
    return run();
  } catch (error) {
    if (error instanceof TerritorialStoreError) throw new TRPCError({ code: error.kind, message: error.message });
    throw error;
  }
}

function assertMunicipality(teams: TerritoryTeam[], ibge: string) {
  const selected = teams.filter(team => team.ibge === ibge);
  if (!selected.length) throw new TRPCError({ code: "BAD_REQUEST", message: "O município não tem equipes ativas na cópia do PEC." });
  return selected;
}

function verifyBoundaryScopes(teams: TerritoryTeam[], ibge: string, { features }: BoundaryCollection) {
  const municipalityTeams = assertMunicipality(teams, ibge);
  for (const { properties } of features) {
    if (properties.layer === "municipio") continue;
    const matches = municipalityTeams.filter(team => team.cnes === properties.cnes);
    if (!matches.length || (properties.layer === "microarea" && matches.filter(team => team.ine === properties.ine).length !== 1)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "O GeoJSON contém um CNES ou par CNES/INE sem correspondência ativa única no município selecionado.",
      });
    }
  }
  return municipalityTeams;
}

export const pecBoundaryRouter = localRpc.router({
  layer: localAuthenticated.input(pecTeamScopeSchema).query(async ({ ctx, input }) => {
    const allowed = ctx.user.role === "admin" || Boolean(ctx.user.pecIdentity &&
      hasPermission(ctx.user, "page:territorio-familias") &&
      authorizeResourceScope(ctx.user, "/local/contributions", input).allowed);
    await auditAccess(ctx.user, "/local/territory-boundary/layer", input.cnes, allowed ? "allowed" : "denied", input.ine)
      .catch(() => { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "O registro de acesso está indisponível." }); });
    if (!allowed) throw new TRPCError({ code: "FORBIDDEN" });
    const teams = (await listTerritoryTeams()).filter(team => team.cnes === input.cnes && team.ine === input.ine);
    if (teams.length !== 1) return null;
    const active = state(() => store.active(teams[0].ibge, dateInBahia.format(new Date())));
    if (!active) return null;
    return {
      id: active.id, source: active.source, validFrom: active.validFrom, validUntil: active.validUntil, approvedAt: active.approvedAt,
      geojson: {
        type: "FeatureCollection" as const,
        features: active.geojson.features.filter(({ properties }) =>
          properties.layer === "municipio" || (properties.cnes === input.cnes &&
            (properties.layer === "ubs" || properties.ine === input.ine))),
      },
    };
  }),
  municipalities: localAuthenticated.query(async ({ ctx }) => {
    requireAdministrator(ctx);
    const mapped = new Map<string, { ibge: string; name: string; scopes: number }>();
    for (const { ibge, municipality } of await listTerritoryTeams()) {
      const previous = mapped.get(ibge);
      mapped.set(ibge, { ibge, name: municipality, scopes: (previous?.scopes ?? 0) + 1 });
    }
    return [...mapped.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }),
  versions: localAuthenticated.input(municipality).query(async ({ ctx, input }) => {
    requireAdministrator(ctx);
    assertMunicipality(await listTerritoryTeams(), input.ibge);
    return state(() => store.list(input.ibge));
  }),
  review: localAuthenticated.input(version).query(async ({ ctx, input }) => {
    requireAdministrator(ctx);
    assertMunicipality(await listTerritoryTeams(), input.ibge);
    return state(() => store.detail(input.ibge, input.id));
  }),
  propose: localAuthenticated.input(boundaryProposalSchema).mutation(async ({ ctx, input }) => {
    const actor = requireAdministrator(ctx, true);
    const teams = verifyBoundaryScopes(await listTerritoryTeams(), input.ibge, input.geojson);
    const snapshot = state(() => store.snapshot(input.ibge));
    const geojson = { ...input.geojson, features: input.geojson.features.slice().sort((a, b) =>
      boundaryFeatureKey(a).localeCompare(boundaryFeatureKey(b))) };
    const affected = new Set([...(snapshot.version?.geojson.features ?? []), ...geojson.features]
      .flatMap(({ properties }) => properties.layer === "microarea" ? [`${properties.cnes}/${properties.ine}`] : []));
    const scopes = teams.filter(({ cnes, ine }) => affected.has(`${cnes}/${ine}`)).map(({ cnes, ine }) => ({ cnes, ine }));
    const asOf = dateInBahia.format(new Date());
    const { domiciles, registrations } = await loadBoundaryReviewData(scopes, asOf);
    const candidate = { ...input, geojson };
    const review = reviewTerritoryBoundary(snapshot.version?.geojson, geojson, domiciles, scopes, asOf);
    return state(() => store.propose(candidate, snapshot.publication.revision, territoryDigest(candidate),
      territoryDigest({ scopes, asOf, domiciles, registrations }), { ...review, registrations }, actor));
  }),
  approve: localAuthenticated.input(version.extend({
    approvalReference: z.string().trim().min(5).max(240), attested: z.literal(true),
  })).mutation(async ({ ctx, input }) => {
    const actor = requireAdministrator(ctx, true);
    assertMunicipality(await listTerritoryTeams(), input.ibge);
    return state(() => store.approve(input.ibge, input.id, input.approvalReference, actor));
  }),
  publish: localAuthenticated.input(version).mutation(async ({ ctx, input }) => {
    const actor = requireAdministrator(ctx, true);
    const selected = state(() => store.detail(input.ibge, input.id));
    verifyBoundaryScopes(await listTerritoryTeams(), input.ibge, selected.geojson);
    return state(() => store.publish(input.ibge, input.id, actor, dateInBahia.format(new Date())));
  }),
  rollback: localAuthenticated.input(municipality.extend({ revision: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const actor = requireAdministrator(ctx, true);
    assertMunicipality(await listTerritoryTeams(), input.ibge);
    return state(() => store.rollback(input.ibge, input.revision, actor, dateInBahia.format(new Date())));
  }),
});
