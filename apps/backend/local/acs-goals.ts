import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { acsScopeSchema, loadAcsOverview } from "./acs-visits";

const goalsPath = "/run/acs-state/acs-goals.json";

export const acsGoalMetricSchema = z.enum(["completed", "recorded", "completion_rate"]);
export type AcsGoalMetric = z.infer<typeof acsGoalMetricSchema>;

export const acsGoalCreateSchema = acsScopeSchema.extend({
  title: z.string().trim().min(3).max(100),
  metric: acsGoalMetricSchema,
  target: z.coerce.number().int().min(1).max(100000),
  professionalId: z.string().trim().max(40).nullable().optional(),
  professionalName: z.string().trim().max(120).nullable().optional(),
  area: z.string().regex(/^(?:\d{2}|FA)$/).nullable().optional(),
  notes: z.string().trim().max(300).optional(),
}).strict().refine(
  input => input.metric !== "completion_rate" || input.target <= 100,
  { message: "Metas de taxa de realização aceitam no máximo 100%.", path: ["target"] },
);

const storedGoalSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{16}$/),
  cnes: z.string(),
  ine: z.string(),
  month: z.string(),
  title: z.string(),
  metric: acsGoalMetricSchema,
  target: z.number(),
  professionalId: z.string().nullable().optional(),
  professionalName: z.string().nullable().optional(),
  area: z.string().nullable().optional(),
  notes: z.string().optional(),
  createdAt: z.string(),
});

export type StoredAcsGoal = z.infer<typeof storedGoalSchema>;

const goalsFileSchema = z.object({
  goals: z.array(storedGoalSchema).default([]),
});

function readStoredGoals(): StoredAcsGoal[] {
  if (!existsSync(goalsPath)) return [];
  try {
    return goalsFileSchema.parse(JSON.parse(readFileSync(goalsPath, "utf8"))).goals;
  } catch {
    return [];
  }
}

async function writeStoredGoals(goals: StoredAcsGoal[]) {
  const tmp = `${goalsPath}.${randomBytes(8).toString("hex")}`;
  try {
    await writeFile(tmp, JSON.stringify({ goals }, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    await rename(tmp, goalsPath);
  } finally {
    await unlink(tmp).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

let goalsQueue: Promise<unknown> = Promise.resolve();
function mutateGoals<T>(fn: (goals: StoredAcsGoal[]) => Promise<T>): Promise<T> {
  const next = goalsQueue.then(() => fn(readStoredGoals()));
  goalsQueue = next.catch(() => undefined);
  return next;
}

export async function loadAcsGoals(scope: z.infer<typeof acsScopeSchema>) {
  const overview = await loadAcsOverview(scope);
  const scoped = readStoredGoals().filter(
    goal => goal.cnes === scope.cnes && goal.ine === scope.ine && goal.month === scope.month,
  );
  const goals = scoped.map(goal => {
    const source = goal.professionalId
      ? overview.professionals.find(item => item.id === goal.professionalId)
      : goal.area
        ? overview.areas.find(item => item.area === goal.area)
        : overview.totals;
    const recorded = overview.period.coverage === "outside" ? 0 : (source?.recorded ?? 0);
    const completed = overview.period.coverage === "outside" ? 0 : (source?.completed ?? 0);
    const currentValue = goal.metric === "recorded"
      ? recorded
      : goal.metric === "completion_rate"
        ? recorded > 0 ? Math.round((1000 * completed) / recorded) / 10 : 0
        : completed;
    const progressPercent = goal.target > 0
      ? Math.min(100, Math.round((1000 * currentValue) / goal.target) / 10)
      : 0;
    const remaining = Math.max(0, Math.round((goal.target - currentValue) * 10) / 10);
    return {
      ...goal,
      currentValue,
      progressPercent,
      remaining,
      achieved: currentValue >= goal.target,
    };
  });
  return { goals, period: overview.period, totals: overview.totals };
}

export function createAcsGoal(input: z.infer<typeof acsGoalCreateSchema>) {
  return mutateGoals(async goals => {
    const created: StoredAcsGoal = {
      id: randomBytes(8).toString("hex"),
      cnes: input.cnes,
      ine: input.ine,
      month: input.month,
      title: input.title,
      metric: input.metric,
      target: input.target,
      professionalId: input.professionalId ?? null,
      professionalName: input.professionalName ?? null,
      area: input.area ?? null,
      notes: input.notes,
      createdAt: new Date().toISOString(),
    };
    goals.unshift(created);
    await writeStoredGoals(goals);
    return created;
  });
}

export function deleteAcsGoal(id: string) {
  return mutateGoals(async goals => {
    const index = goals.findIndex(goal => goal.id === id);
    if (index === -1) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Meta não encontrada." });
    }
    goals.splice(index, 1);
    await writeStoredGoals(goals);
  });
}
