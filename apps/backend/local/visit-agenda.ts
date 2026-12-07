import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { pecTeamScopeSchema, type PecTeamScope } from "@shared/pec-scope";
import { auditAccess, authorizeResourceScope } from "./access";
import { hasPermission } from "./rbac";
import { requireActiveTeam } from "./pec-directory";
import { localAuthenticated, localRpc, type LocalTrpcContext } from "./trpc";
import {
  assertBookablePecPeople, checkPecAgendaScope, listPecAgendaPeople, listPecAgendaWorkers, loadPecAgendaDirectory,
} from "./visit-agenda-directory";
import { agendaPeriod, agendaTimeZone, AgendaStoreError, createAgendaStore } from "./visit-agenda-store";

const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const date = z.iso.date().refine(value => /^[1-9]\d{3}-/.test(value), "Informe uma data válida.");
const personId = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value =>
  value.length < 19 || value <= "9223372036854775807");
const bookingFields = {
  date,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationMinutes: z.number().int().min(15).max(180).default(30),
  workerId: personId,
};
const revisionFields = { id: z.uuid(), revision: z.number().int().positive() };
const agenda = createAgendaStore();

async function authorize(ctx: LocalTrpcContext & { user: NonNullable<LocalTrpcContext["user"]> },
  input: PecTeamScope, action: string, post = false) {
  const allowed = ctx.user.role === "admin" || Boolean(ctx.user.pecIdentity &&
    hasPermission(ctx.user, "page:eventos-visita") &&
    authorizeResourceScope(ctx.user, "/local/acs/active-search", input).allowed);
  await auditAccess(ctx.user, `/local/acs/agenda/${action}`, input.cnes, allowed ? "allowed" : "denied", input.ine)
    .catch(() => { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "O registro de acesso está indisponível." }); });
  if (!allowed) throw new TRPCError({ code: "FORBIDDEN", message: "Seu perfil não permite esta agenda da equipe." });
  if (post && (ctx.req.method !== "POST" || !ctx.sameOrigin(ctx.req) || !ctx.req.is("application/json"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Origem da solicitação inválida." });
  }
  await requireActiveTeam(input);
  ctx.res.setHeader("Cache-Control", "no-store");
}

function local<T>(run: () => T) {
  try { return run(); }
  catch (error) {
    if (error instanceof AgendaStoreError) throw new TRPCError({ code: error.kind, message: error.message });
    throw error;
  }
}

export const pecAgendaRouter = localRpc.router({
  list: localAuthenticated.input(pecTeamScopeSchema.extend({ month, date: date.optional() })
    .refine(input => !input.date || input.date.slice(0, 7) === input.month, "A data deve estar na competência selecionada."))
    .query(async ({ ctx, input }) => {
      await authorize(ctx, input, "list");
      const range = agendaPeriod(input.month, input.date);
      const entries = local(() => agenda.list(input, range));
      const directory = await loadPecAgendaDirectory(input, range, [...new Set(entries.map(entry => entry.recipientId))]);
      const workers = new Map(directory.workers.map(worker => [worker.id, worker]));
      const residents = new Map(directory.residents.map(resident => [resident.id, resident]));
      return {
        scope: { cnes: input.cnes, ine: input.ine, month: input.month }, timeZone: agendaTimeZone,
        local: { source: "SUS_ANALYTICS_LOCAL" as const, entries: entries.map(({ workerId, recipientId, ...entry }) => ({
          ...entry,
          worker: workers.get(workerId) ?? { id: "", name: "Profissional indisponível no cadastro da equipe" },
          recipient: residents.get(recipientId) ?? { id: "", name: "Morador indisponível no cadastro da equipe" },
        })) },
        pec: { source: "PEC_COPY" as const, entries: directory.visits, readOnly: true as const },
      };
    }),
  workers: localAuthenticated.input(pecTeamScopeSchema).query(async ({ ctx, input }) => {
    await authorize(ctx, input, "workers");
    return listPecAgendaWorkers(input);
  }),
  people: localAuthenticated.input(pecTeamScopeSchema.extend({
    query: z.string().trim().max(100).default(""), page: z.number().int().min(1).max(500).default(1),
  })).mutation(async ({ ctx, input }) => {
    await authorize(ctx, input, "people", true);
    return listPecAgendaPeople(input);
  }),
  schedule: localAuthenticated.input(pecTeamScopeSchema.extend({ ...bookingFields, recipientId: personId }))
    .mutation(async ({ ctx, input }) => {
      await authorize(ctx, input, "schedule", true);
      await assertBookablePecPeople(input);
      return local(() => agenda.schedule(input));
    }),
  reschedule: localAuthenticated.input(pecTeamScopeSchema.extend({ ...bookingFields, ...revisionFields }))
    .mutation(async ({ ctx, input }) => {
      await authorize(ctx, input, "reschedule", true);
      const current = local(() => agenda.getCurrent(input));
      await assertBookablePecPeople({ ...input, recipientId: current.recipientId });
      return local(() => agenda.reschedule(input));
    }),
  cancel: localAuthenticated.input(pecTeamScopeSchema.extend(revisionFields))
    .mutation(async ({ ctx, input }) => {
      await authorize(ctx, input, "cancel", true);
      await checkPecAgendaScope(input);
      return local(() => agenda.cancel(input));
    }),
});
