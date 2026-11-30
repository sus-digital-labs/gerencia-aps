import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { json, Router, type ErrorRequestHandler, type Request, type RequestHandler } from "express";
import { ZodError } from "zod";
import {
  acsMapSchema, acsRankingSchema, acsScopeSchema, acsTasksSchema, acsTimelineSchema,
  loadAcsDirectory, loadAcsMap, loadAcsOverview, loadAcsRanking, loadAcsTimeline,
} from "./acs-visits";
import { acsTaskUpdateSchema, loadAcsTasks, updateAcsTask } from "./acs-tasks";
import {
  acsActiveSearchSchema, acsActiveSearchTaskSchema, createOrUpdateActiveSearchTask, loadAcsActiveSearch,
} from "./acs-active-search";
import type { LocalPrincipal } from "./users";
import { acsGoalCreateSchema, createAcsGoal, deleteAcsGoal, loadAcsGoals } from "./acs-goals";
import {
  careTaskCreateSchema, careTaskScopeSchema, careTaskStatusSchema, createCareTask, listCareTasks, updateCareTaskStatus,
} from "./care-tasks";

function endpoint(load: (req: Request) => unknown | Promise<unknown>): RequestHandler {
  return async (req, res) => {
    try {
      res.json(await load(req));
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ message: "Confira o período, a equipe e os filtros da Gestão ACS." });
      } else if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
      } else {
        res.status(503).json({ message: "A Gestão ACS está temporariamente indisponível." });
      }
    }
  };
}

export function acsRouter(
  sameOrigin: (req: Request) => boolean,
  userUnits: (req: Request) => string[] | null,
  currentUser?: (req: Request) => LocalPrincipal | undefined,
) {
  const router = Router();
  router.get("/directory", endpoint(async req => {
    const directory = await loadAcsDirectory();
    const units = userUnits(req);
    const cnes = units?.length === 1 ? units[0] : null;
    return { ...directory, defaultMonth: units ? directory.today.slice(0, 7) : directory.defaultMonth,
      userCnes: cnes, defaultCnes: units?.[0] ?? null, restricted: units !== null,
      teams: units ? directory.teams.filter(team => units.includes(team.cnes)) : directory.teams };
  }));
  router.get("/overview", endpoint(req => loadAcsOverview(acsScopeSchema.parse(req.query))));
  router.get("/map", endpoint(req => loadAcsMap(acsMapSchema.parse(req.query))));
  router.get("/ranking", endpoint(req => loadAcsRanking(acsRankingSchema.parse(req.query))));
  router.get("/timeline", endpoint(req => loadAcsTimeline(acsTimelineSchema.parse(req.query))));
  router.get("/tasks", endpoint(req => loadAcsTasks(acsTasksSchema.parse(req.query))));
  router.get("/active-search", endpoint(req => loadAcsActiveSearch(acsActiveSearchSchema.parse(req.query), currentUser?.(req))));
  router.post("/active-search/task", (req, res, next) => {
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a Busca Ativa para criar ou atualizar uma tarefa." });
      return;
    }
    next();
  }, json({ limit: "2kb" }), endpoint(req => createOrUpdateActiveSearchTask(acsActiveSearchTaskSchema.parse(req.body))));
  router.get("/goals", endpoint(req => loadAcsGoals(acsScopeSchema.parse(req.query))));
  router.post("/goals", (req, res, next) => {
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a Gestão ACS para salvar metas." });
      return;
    }
    next();
  }, json({ limit: "4kb" }), async (req, res) => {
    try {
      const created = await createAcsGoal(acsGoalCreateSchema.parse(req.body));
      res.status(201).json(created);
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ message: "Confira os campos da meta de ACS." });
      } else if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
      } else {
        res.status(503).json({ message: "Não foi possível salvar a meta de ACS." });
      }
    }
  });
  router.delete("/goals/:id", async (req, res) => {
    if (!sameOrigin(req)) {
      res.status(403).json({ message: "Abra a Gestão ACS para excluir metas." });
      return;
    }
    if (!/^[0-9a-f]{16}$/.test(req.params.id)) {
      res.status(400).json({ message: "Identificador de meta inválido." });
      return;
    }
    try {
      await deleteAcsGoal(req.params.id);
      res.status(204).end();
    } catch (error) {
      if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
      } else {
        res.status(503).json({ message: "Não foi possível excluir a meta de ACS." });
      }
    }
  });
  router.post("/tasks/status", (req, res, next) => {
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a Gestão ACS para alterar uma tarefa." });
      return;
    }
    next();
  }, json({ limit: "2kb" }), endpoint(req => updateAcsTask(acsTaskUpdateSchema.parse(req.body))));
  // Tarefas de visita criadas na lista nominal: o cidadão vai para o ACS responsável pela microárea.
  router.get("/care-tasks", endpoint(req => listCareTasks(careTaskScopeSchema.parse(req.query))));
  router.post("/care-tasks", (req, res, next) => {
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a lista nominal para criar uma tarefa de visita." });
      return;
    }
    next();
  }, json({ limit: "4kb" }), async (req, res) => {
    try {
      const parsed = careTaskCreateSchema.parse(req.body);
      const author = currentUser?.(req)?.name;
      const created = await createCareTask({ ...parsed, ...(author ? { createdBy: author } : {}) });
      res.status(201).json(created);
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ message: "Confira os dados da tarefa de visita." });
      } else if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
      } else {
        res.status(503).json({ message: "Não foi possível criar a tarefa de visita." });
      }
    }
  });
  router.post("/care-tasks/status", (req, res, next) => {
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a lista nominal para alterar uma tarefa de visita." });
      return;
    }
    next();
  }, json({ limit: "2kb" }), endpoint(req => updateCareTaskStatus(careTaskStatusSchema.parse(req.body))));
  const handleBodyError: ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(400).json({ message: "Os dados da tarefa são inválidos." });
  };
  router.use(handleBodyError);
  return router;
}
