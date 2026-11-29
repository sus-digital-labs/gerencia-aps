import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { json, Router, type ErrorRequestHandler, type Request } from "express";
import { z, ZodError } from "zod";
import { auditAccess } from "./access";
import { canReadNominal } from "./pec-identity";
import type { LocalPrincipal } from "./users";
import { citizenVisitsRequest, cohortDetailRequest, loadCitizenVisits } from "./territory-cohort";
import { followScoreRequest, followUpRequest, loadCohortDetail, loadFollowScore, loadFollowUp } from "./territory-follow-up";
import { familyVisitRequest, loadFamilyVisits } from "./territory-families";

type Workspace = "visits" | "follow-up";
type Gate = { care: boolean; allowed: boolean };

function grant(user: LocalPrincipal, mode: Workspace, scope: { cnes: string; ine: string }): Gate {
  if (user.role === "admin") return { allowed: true, care: true };
  if (!user.pecIdentity) return { allowed: mode === "visits" && scope.cnes === user.cnes, care: false };
  const assignments = user.pecIdentity.assignments.filter(a => a.cnes === scope.cnes &&
    (!a.ine || scope.ine === a.ine) && canReadNominal(a.resources));
  const has = (paths: string[]) => assignments.some(a => paths.some(path =>
    a.resources.some(resource => resource === path || resource.startsWith(path + "/"))));
  const care = has(["Acompanhamentos/Condições de saúde", "Acompanhamentos/Cidadãos vinculados", "Visualizar prontuário"]);
  return { care, allowed: mode === "visits" ? has(["Relatórios/Produção/Visita domiciliar"]) : care };
}

const outcomes: Record<string, string> = { "1": "Realizada", "2": "Recusada", "3": "Ausente", unknown: "Não informado" };
type Sheet = Array<Array<string | number | null>>;

async function xlsx(rows: Sheet) {
  const { utils, write } = await import("xlsx");
  const workbook = utils.book_new();
  // AOA strings become text cells. No user-sourced value is interpreted as a formula.
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), "Resultado");
  return write(workbook, { bookType: "xlsx", type: "buffer" }) as Buffer;
}
async function pdf(rows: Sheet) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const document = new jsPDF({ orientation: "landscape" });
  autoTable(document, { head: [rows[0].map(cell => String(cell ?? ""))],
    body: rows.slice(1).map(row => row.map(cell => String(cell ?? ""))) });
  return Buffer.from(document.output("arraybuffer"));
}

export function territoryWorkspaces(sameOrigin: (req: Request) => boolean, principal: (req: Request) => LocalPrincipal) {
  const router = Router();
  router.use((req, res, next) => {
    if (process.env.SUS_TERRITORY_WORKSPACES === "off") {
      res.status(503).json({ message: "Esta consulta está desativada no perfil local." }); return;
    }
    if (req.method !== "POST" || !sameOrigin(req) || !req.is("application/json")) {
      res.status(403).json({ message: "Abra a consulta no SUS Analytics local." }); return;
    }
    next();
  }, json({ limit: "2kb" }));
  const handleBodyError: ErrorRequestHandler = (_err, _req, res, _next) => {
    res.status(400).json({ message: "Os parâmetros da consulta são inválidos." });
  };
  router.use(handleBodyError);

  function mount<T extends z.ZodType<{ cnes: string; ine: string }>>(
    path: string, mode: Workspace, schema: T,
    load: (input: z.output<T>, user: LocalPrincipal, gate: Gate, signal: AbortSignal) => Promise<unknown>,
    format?: "xlsx" | "pdf",
  ) {
    router.post(path, async (req, res) => {
      try {
        const input = schema.parse(req.body);
        const user = principal(req);
        const gate = grant(user, mode, input);
        const clinicalSegment = "segment" in input && ["pregnancy", "hypertension", "diabetes"].some(group => group === input.segment);
        const allowed = gate.allowed && (!clinicalSegment || gate.care) && (!format || user.role === "admin");
        const auditScope = { cnes: input.cnes, ine: input.ine };
        await auditAccess(user, "/local/workspaces" + path, input.cnes, allowed ? "allowed" : "denied", auditScope.ine);
        if (!allowed) throw new TRPCError({ code: "FORBIDDEN", message: "Seu perfil não permite esta consulta no recorte." });
        const cancellation = new AbortController();
        const cancel = () => cancellation.abort();
        res.once("close", cancel);
        let result: unknown;
        try { result = await load(input, user, gate, cancellation.signal); }
        finally { res.removeListener("close", cancel); }
        if (res.destroyed) return;
        if (!format) { res.json(result); return; }
        const filename = path.startsWith("/families/") ? "familias-visitadas-pagina"
          : mode === "visits" ? "cidadaos-visitados-pagina" : "acompanhamento-agregado";
        res.attachment(`${filename}.${format}`).send(result);
      } catch (error) {
        if (res.destroyed) return;
        if (error instanceof ZodError) {
          res.status(400).json({ message: "Confira a competência, a equipe e os filtros da consulta." });
        } else if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
          res.status(getHTTPStatusCodeFromError(error)).json({ message: error.message });
        } else {
          res.status(503).json({ message: "A consulta territorial está temporariamente indisponível." });
        }
      }
    });
  }

  mount("/visits", "visits", citizenVisitsRequest, (input,_user,_gate,signal) => loadCitizenVisits(input,signal));
  mount("/families", "visits", familyVisitRequest, (input,_user,_gate,signal) => loadFamilyVisits(input,signal));
  mount("/follow-up", "follow-up", followUpRequest, (input,_user,_gate,signal) => loadFollowUp(input,signal));
  mount("/follow-up/score", "follow-up", followScoreRequest, input => loadFollowScore(input));
  mount("/visits/detail", "visits", cohortDetailRequest, (input,user,gate,signal) =>
    loadCohortDetail(input,user.role === "admin",gate.care,signal));
  mount("/follow-up/detail", "follow-up", cohortDetailRequest, (input,user,_gate,signal) =>
    loadCohortDetail(input,user.role === "admin",true,signal));

  for (const format of ["xlsx", "pdf"] as const) {
    mount(`/visits/${format}`, "visits", citizenVisitsRequest, async (input,_user,_gate,signal) => {
      const result = await loadCitizenVisits(input,signal);
      const rows: Sheet = [
        ["Nome", "Nascimento", "Idade", "Mãe", "Microárea atual", "Última tentativa", "Desfecho", "Última realizada"],
        ...result.rows.map(r => [r.name,r.birth,r.age,r.mother,r.area,r.attempt,r.outcome ? outcomes[r.outcome] : null,r.last]),
      ];
      rows.push([], ["PEC local", result.period.queriedAt, "Página", result.page, "INE", input.ine],
        ["Início", result.period.start, "Fim", result.period.asOf]);
      return format === "xlsx" ? xlsx(rows) : pdf(rows);
    }, format);
    mount(`/families/${format}`, "visits", familyVisitRequest, async (input,_user,_gate,signal) => {
      const result = await loadFamilyVisits(input,signal);
      const rows: Sheet = [["Responsável familiar","Nascimento","Idade","MA","Visitado","Dias"],
        ...result.rows.map(r => [r.name,r.birth,r.age,r.area,r.last,r.days])];
      rows.push([], ["PEC local",result.period.queriedAt,"Página",result.page]);
      return format === "xlsx" ? xlsx(rows) : pdf(rows);
    }, format);
  }

  mount("/follow-up/xlsx", "follow-up", followUpRequest, async (input,_user,_gate,signal) => {
    const result = await loadFollowUp(input,signal);
    return xlsx([
      ["Microárea atual", "População", "Pessoas acompanhadas", "Percentual", "CI em 24 meses", "Sem prática"],
      ...[{ ...result.totals, area: "Equipe" }, ...result.areas].map(r =>
        [r.area,r.population,r.tracked,r.population ? 100 * r.tracked / r.population : null,r.ciFresh,r.missingPractice]),
      [], ["PEC local", result.period.queriedAt, "INE", input.ine],
      ["Início", result.period.start, "Fim", result.period.asOf],
    ]);
  }, "xlsx");
  return router;
}
