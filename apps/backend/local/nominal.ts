import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { currentApsCompetence } from "@shared/aps-competence";
import { isCarePracticeNominalCode, NOMINAL_METRIC_CODES } from "@shared/aps-indicators";
import { isValidPracticeForIndicator } from "@shared/indicator-practices";
import { pecTeamScopeSchema } from "@shared/pec-scope";
import { canOpenScreen, satisfies } from "@shared/rbac-access";
import { CARE_LINE_CODES, type CareLineCode } from "@shared/territorial-classification";
import { apsCompetenceSchema } from "./indicators";
import { authorizeResourceScope } from "./access";
import type { LocalPrincipal } from "./users";
import { competenceEnd, loadIndicatorContributions } from "./analytics/pec-quality-source";
import { loadB2Contributions } from "./analytics/pec-oral-care";
import { loadM1Contributions } from "./analytics/pec-emulti-attendance";
import { loadCvatContributions, loadCvatPersonDetail } from "./analytics/pec-territorial";
import { loadMaternalContributions } from "./analytics/pec-maternal-care";
import { loadChronicContributions } from "./analytics/pec-chronic-care";
import { loadPreventiveContributions } from "./analytics/pec-preventive-care";
import { requireActiveTeam } from "./pec-directory";
import { queryPEC } from "./pec-db";

const defaultPageSize = 50;
/** Página da lista nominal: o painel de vínculos pede 10 linhas para caber numa tela. */
const pageSize = defaultPageSize;
export const rosterRequestSchema = pecTeamScopeSchema.extend({
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const contributionRequestSchema = rosterRequestSchema.extend({
  code: z.enum(NOMINAL_METRIC_CODES),
  pageSize: z.coerce.number().int().min(1).max(defaultPageSize).default(defaultPageSize),
  month: apsCompetenceSchema,
  contribution: z.enum(["counted", "pending"]).optional(),
  practice: z.string().regex(/^[A-Za-z_]{1,20}$/).optional(),
  search: z.string().trim().max(90).optional(),
  area: z.string().regex(/^(?:\d{2}|FA|unknown)$/).optional(),
  territorialFilter: z.enum(["all", "tracked", "untracked", "outdated"]).optional(),
  careLine: z.enum(["all", "with_care", "pending_care", "only_territorial", "insufficient", "C2", "C3", "C4", "C5", "C6", "C7"]).optional(),
  cohortStage: z.enum(["ongoing", "completed", "postpartum", "trimester_1", "trimester_2", "trimester_3", "ongoing_no_dum"]).optional(),
});

/** Detalhe de uma linha da lista do CVAT: mesma competência e equipe da lista, um cidadão pelo id do PEC. */
export const contributionDetailRequestSchema = pecTeamScopeSchema.extend({
  month: apsCompetenceSchema,
  person: z.string().regex(/^[1-9]\d{0,17}$/),
}).strict();

export async function loadContributionDetail(input: z.infer<typeof contributionDetailRequestSchema>) {
  if (input.month >= currentApsCompetence()) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O detalhe exige competência encerrada." });
  }
  const { typeCode } = await requireActiveTeam(input);
  if (typeCode !== "70" && typeCode !== "76") throw new TRPCError({ code: "FORBIDDEN", message: "Esta lista do CVAT se aplica a eSF e eAP." });
  return loadCvatPersonDetail(input);
}

export async function loadRoster(input: z.infer<typeof rosterRequestSchema>) {
  await requireActiveTeam(input);
  const { cnes, ine, page } = input;
  const names = await queryPEC<{ name: string }>(`
    SELECT COALESCE(NULLIF(btrim(c.no_social), ''), btrim(c.no_cidadao)) AS name
    FROM tb_cidadao_vinculacao_equipe v
    JOIN tb_cidadao c ON c.co_seq_cidadao = v.co_cidadao
    WHERE v.nu_cnes = $1 AND v.nu_ine = $2
      AND v.st_saida_cadastro_obito = 0 AND v.st_saida_cadastro_territorio = 0
      AND c.st_ativo_para_exibicao = 1 AND c.st_ativo = 1 AND c.st_faleceu = 0
      AND c.dt_obito IS NULL AND nullif(btrim(c.no_cidadao), '') IS NOT NULL
    ORDER BY name, c.co_seq_cidadao
    LIMIT $3 OFFSET $4`, [cnes, ine, pageSize + 1, (page - 1) * pageSize]);
  return { rows: names.slice(0, pageSize), page, hasNextPage: page < 500 && names.length > pageSize };
}

function allowedCareLinesForUser(user: LocalPrincipal | undefined, cnes: string, ine: string): readonly CareLineCode[] {
  if (!user) return [];
  if (user.role === "admin") return CARE_LINE_CODES;
  if (!canOpenScreen(user, "/indicadores-aps/esf-eap") && !satisfies(user.permissions, [["page:esf-eap"], ["module:indicadores-aps"]])) {
    return [];
  }
  const scoped = authorizeResourceScope(user, "/local/contributions", { cnes, ine });
  return scoped.allowed ? CARE_LINE_CODES : [];
}

export async function loadContributions(input: z.infer<typeof contributionRequestSchema>, user?: LocalPrincipal) {
  const currentMonth = currentApsCompetence();
  if (input.month >= currentMonth) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A lista do indicador exige competência encerrada." });
  }
  const { typeCode } = await requireActiveTeam(input);
  const { code } = input;
  if (code === "CVAT1" || code === "CVAT2" || code === "CVAT3" || code === "CVAT4") {
    if (input.practice) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Filtro de boa prática não se aplica a este indicador." });
    }
    if (typeCode !== "70" && typeCode !== "76") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Esta lista do CVAT se aplica a eSF e eAP." });
    }
    const allowedCareLines = user ? allowedCareLinesForUser(user, input.cnes, input.ine) : [];
    return loadCvatContributions({ ...input, pageSize: input.pageSize, code, currentMonth, allowedCareLines });
  }
  const primaryTeamCodes = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
  const expectedTypes = primaryTeamCodes.includes(code) ? ["70", "76"] : code === "M1" ? ["72"] : ["71"];
  if (!expectedTypes.includes(typeCode ?? "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "O indicador selecionado não se aplica a esta equipe." });
  }
  if (input.practice && !isValidPracticeForIndicator(code, input.practice)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Boa prática inválida para o indicador selecionado." });
  }
  const request = { ...input, pageSize: input.pageSize, currentMonth };
  const result = code === "B2" ? await loadB2Contributions(request)
    : code === "M1" ? await loadM1Contributions(request)
    : isCarePracticeNominalCode(code) ? (
      code === "C2" || code === "C3"
        ? await loadMaternalContributions({ ...request, code })
        : code === "C4" || code === "C5" || code === "C6"
          ? await loadChronicContributions({ ...request, code })
          : await loadPreventiveContributions(request)
    )
    : await loadIndicatorContributions({ ...request, code });
  if (!result.sourceThrough || result.sourceThrough < competenceEnd(input.month)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A cópia do PEC ainda não cobre toda a competência." });
  }
  return result;
}
