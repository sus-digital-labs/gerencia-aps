import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { TRPCError } from "@trpc/server";
import { Router, json, type ErrorRequestHandler, type Request } from "express";
import { z } from "zod";
import { feedbackReadIds, type FeedbackReadId } from "@shared/feedback-consultas";
import type { PecTeamScope } from "@shared/pec-scope";
import { auditAccess } from "./access";
import { administrativeReads, clinicalReads, feedbackQuerySchema, loadFeedbackQuery } from "./feedback-queries";
import type { LocalPrincipal } from "./users";

function mayRead(user: LocalPrincipal, view: FeedbackReadId, scope: PecTeamScope) {
  if (user.role==="admin") return true;
  if (administrativeReads.has(view)) return false;
  if (!user.pecIdentity) return user.cnes===scope.cnes && !clinicalReads.has(view);
  const resources = user.pecIdentity.assignments.filter(a=>a.cnes===scope.cnes && (!a.ine || a.ine===scope.ine)).flatMap(a=>a.resources);
  const has = (path: string) => resources.some(item=>item===path || item.startsWith(path+"/"));
  if (view==="agenda" || view==="atendimentos-pessoa") return has("Visualizar prontuário");
  if (view==="campanha-gripe" || view==="dose-imunizante") return has("Visualizar prontuário") || has("Vacinação");
  if (view==="pbf-criancas-mulheres" || view==="pbf-gestantes") return has("Visualizar prontuário") || has("Acompanhamentos/Condições de saúde");
  if (view==="cadastro-individual") return has("Gestão de cadastros/Visualizar cadastro individual") || has("Visualizar prontuário");
  if (clinicalReads.has(view)) return has("Acompanhamentos/Condições de saúde") || has("Visualizar prontuário");
  if (view==="envio-app") return has("Relatórios/Produção/Visita domiciliar");
  return has("Relatórios");
}

export function feedbackReads(sameOrigin: (req: Request) => boolean, principal: (req: Request) => LocalPrincipal) {
  const router = Router();
  const readId = z.enum(feedbackReadIds);
  router.post("/:view",(req,res,next)=>{
    if (!sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({message:"Abra a consulta no SUS Analytics local."});
      return;
    }
    next();
  },json({limit:"2kb"}),async (req,res)=>{
    const view = readId.safeParse(req.params.view);
    if (!view.success) { res.status(404).json({message:"Consulta indisponível."}); return; }
    const input = feedbackQuerySchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({message:"Confira a equipe, os filtros e o intervalo de até 93 dias."});return;
    }
    const user = principal(req);
    const allowed = mayRead(user,view.data,input.data);
    const cancellation = new AbortController();
    const cancel = () => cancellation.abort();
    res.once("close",cancel);
    try {
      await auditAccess(user,`/local/feedback/${view.data}`,input.data.cnes,allowed ? "allowed" : "denied",input.data.ine);
      if (!allowed) {
        res.status(403).json({message:"Seu perfil não permite esta consulta no recorte selecionado."});return;
      }
      const data = await loadFeedbackQuery(view.data,input.data,cancellation.signal);
      if (!res.destroyed) res.json(data);
    } catch (error) {
      if (res.destroyed) return;
      if (error instanceof TRPCError && error.code!=="INTERNAL_SERVER_ERROR") {
        res.status(getHTTPStatusCodeFromError(error)).json({message:error.message});
      } else {
        res.status(503).json({message:"A consulta ao PEC local está temporariamente indisponível."});
      }
    } finally {
      res.removeListener("close",cancel);
    }
  });
  const malformed: ErrorRequestHandler = (_error,_req,res,_next) => {
    res.status(400).json({message:"Os parâmetros da consulta são inválidos."});
  };
  router.use(malformed);
  return router;
}
