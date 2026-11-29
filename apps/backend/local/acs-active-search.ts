import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { currentApsCompetence } from "@shared/aps-competence";
import { getIndicatorPractices } from "@shared/indicator-practices";
import { pecTeamScopeSchema } from "@shared/pec-scope";
import { canOpenScreen, satisfies } from "@shared/rbac-access";
import {
  ACTIVE_SEARCH_ACTION_LABELS, classifyCareReasonAction, selectPrimaryAction,
  type ActiveSearchActionKind, type ActiveSearchReason,
} from "@shared/acs-active-search";
import { CARE_LINE_CODES, CARE_LINE_SHORT_LABELS, type CareLineCode } from "@shared/territorial-classification";
import { authorizeResourceScope } from "./access";
import type { LocalPrincipal } from "./users";
import { loadTeamCareClassification } from "./analytics/pec-care-classification";
import { territorialCtes } from "./analytics/pec-cvat-sql";
import { competenceEnd } from "./analytics/pec-quality-source";
import { getAcsTaskState, isAcsTaskToken, type AcsTaskStatus } from "./acs-state";
import { apsCompetenceSchema } from "./indicators";
import { queryPEC } from "./pec-db";
import { requireActiveTeam } from "./pec-directory";

export const acsActiveSearchSchema = pecTeamScopeSchema.extend({
  month: apsCompetenceSchema.optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  actionKind: z.enum(["all", "visit", "registry_review", "clinical_referral", "guidance"]).default("all"),
  source: z.enum(["all", "care", "cvat", "registry"]).default("all"),
  line: z.enum(["all", "C2", "C3", "C4", "C5", "C6", "C7"]).default("all"),
  area: z.string().regex(/^(?:\d{2}|FA|unknown)$/).optional(),
  search: z.string().trim().max(90).optional(),
  taskStatus: z.enum(["all", "uncreated", "open", "completed"]).default("all"),
});

export const acsActiveSearchTaskSchema = z.strictObject({
  token: z.string().refine(isAcsTaskToken),
  status: z.enum(["open", "completed"]).default("open"),
});

type SqlRow = {
  cutoff: string | null;
  person: string;
  name: string;
  birth_date: string | null;
  mother_name: string | null;
  registry_micro_area: string | null;
  individual_date: string | null;
  household_date: string | null;
  individual_current: boolean;
  household_current: boolean;
  tracked: boolean;
  last_visit_date: string | null;
  last_visit_outcome: string | null;
  last_visit_micro_area: string | null;
  last_visit_professional: string | null;
};

function allowedCareLinesForUser(user: LocalPrincipal | undefined, cnes: string, ine: string): readonly CareLineCode[] {
  if (!user) return [];
  if (user.role === "admin") return CARE_LINE_CODES;
  if (!canOpenScreen(user, "/indicadores-aps/esf-eap") && !satisfies(user.permissions, [["page:esf-eap"], ["module:indicadores-aps"]])) {
    return [];
  }
  return authorizeResourceScope(user, "/local/contributions", { cnes, ine }).allowed ? CARE_LINE_CODES : [];
}

function outcomeLabel(code: string | null) {
  if (code === "1") return "Realizada";
  if (code === "2") return "Recusada";
  if (code === "3") return "Ausente";
  return null;
}

const activeSearchSql = `
  WITH ${territorialCtes(true)},
  last_visit AS (
    SELECT DISTINCT ON (fp.person)
      fp.person,
      f.co_dim_tempo AS day,
      o.nu_identificador AS outcome_code,
      CASE
        WHEN NULLIF(btrim(f.nu_micro_area), '') IS NULL THEN NULL
        WHEN upper(btrim(f.nu_micro_area)) = 'FA' THEN 'FA'
        WHEN btrim(f.nu_micro_area) ~ '^[0-9]{1,2}$' THEN lpad(btrim(f.nu_micro_area), 2, '0')
        ELSE 'unknown'
      END AS visit_micro_area,
      NULLIF(btrim(pro.no_profissional), '') AS professional_name
    FROM fact_people fp
    JOIN tb_fat_visita_domiciliar f ON f.co_fat_cidadao_pec = fp.fact_person
      AND f.co_dim_tempo BETWEEN fp.first_day AND fp.last_day
    LEFT JOIN tb_dim_desfecho_visita o ON o.co_seq_dim_desfecho_visita = f.co_dim_desfecho_visita
    LEFT JOIN tb_dim_profissional pro ON pro.co_seq_dim_profissional = f.co_dim_profissional AND pro.st_registro_valido = 1
    GROUP BY fp.person, f.co_dim_tempo, o.nu_identificador, f.nu_micro_area, pro.no_profissional, f.co_seq_fat_visita_domiciliar
    ORDER BY fp.person, f.co_dim_tempo DESC, f.co_seq_fat_visita_domiciliar DESC
  ),
  base_people AS (
    SELECT
      r.person::text AS person,
      COALESCE(NULLIF(btrim(c.no_social), ''), btrim(c.no_cidadao)) AS name,
      c.dt_nascimento::date::text AS birth_date,
      NULLIF(btrim(c.no_mae), '') AS mother_name,
      COALESCE(NULLIF(btrim(r.micro_area), ''), NULLIF(btrim(c.nu_micro_area), '')) AS registry_micro_area,
      CASE WHEN r.individual IS NOT NULL THEN to_char(to_date(r.individual::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS individual_date,
      CASE WHEN r.household IS NOT NULL THEN to_char(to_date(r.household::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS household_date,
      ((r.individual >= r.renewal_start) IS TRUE) AS individual_current,
      ((r.household >= r.renewal_start) IS TRUE) AS household_current,
      (t.person IS NOT NULL) AS tracked,
      CASE WHEN lv.day IS NOT NULL THEN to_char(to_date(lv.day::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS last_visit_date,
      lv.outcome_code AS last_visit_outcome,
      lv.visit_micro_area AS last_visit_micro_area,
      lv.professional_name AS last_visit_professional
    FROM roster r
    JOIN tb_cidadao c ON c.co_seq_cidadao = r.person
    LEFT JOIN tracked t ON t.month = r.month AND t.person = r.person
    LEFT JOIN last_visit lv ON lv.person = r.person
    WHERE (SELECT day FROM cutoff) >= $4
  )
  SELECT cutoff.day AS cutoff, bp.*
  FROM cutoff CROSS JOIN base_people bp
  ORDER BY bp.name, bp.person
`;

export async function loadAcsActiveSearch(
  input: z.infer<typeof acsActiveSearchSchema>,
  user?: LocalPrincipal,
) {
  const currentMonth = currentApsCompetence();
  const team = await requireActiveTeam({ cnes: input.cnes, ine: input.ine });
  const teamType = (team.typeCode === "76" ? "76" : "70") as "70" | "76";
  if (team.typeCode !== "70" && team.typeCode !== "76") {
    throw new TRPCError({ code: "FORBIDDEN", message: "A busca ativa territorial se aplica a equipes eSF e eAP." });
  }

  let month = input.month;
  if (!month || month >= currentMonth) {
    const [yearStr, monStr] = currentMonth.split("-").map(Number);
    const prevDate = new Date(Date.UTC(yearStr, monStr - 2, 1));
    month = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  const end = competenceEnd(month);
  const rows = await queryPEC<SqlRow>(activeSearchSql, [input.cnes, input.ine, [month], end], { setBased: true });
  const sourceThrough = rows[0]?.cutoff ?? null;
  if (!sourceThrough || sourceThrough < end) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "A cópia do PEC local ainda não cobre o fechamento desta competência.",
    });
  }

  const allowedCareLines = allowedCareLinesForUser(user, input.cnes, input.ine);
  const careIndex = allowedCareLines.length > 0
    ? await loadTeamCareClassification({
      cnes: input.cnes,
      ine: input.ine,
      month,
      currentMonth,
      allowedLines: allowedCareLines,
    })
    : null;

  const practiceLabelByKey = new Map<string, string>();
  for (const code of CARE_LINE_CODES) {
    for (const def of getIndicatorPractices(code)) {
      practiceLabelByKey.set(`${code}:${def.id}`, def.shortLabel);
    }
  }
  const pendingPracticesByPerson = new Map<string, Map<CareLineCode, string[]>>();
  if (careIndex) {
    for (const code of CARE_LINE_CODES) {
      for (const item of careIndex.rowsByLine[code]) {
        const personMap = pendingPracticesByPerson.get(item.person) ?? new Map<CareLineCode, string[]>();
        personMap.set(code, item.pendingPracticeIds);
        pendingPracticesByPerson.set(item.person, personMap);
      }
    }
  }

  type BuiltRow = {
    person: string;
    name: string;
    birthDate: string | null;
    motherName: string | null;
    registryMicroArea: string | null;
    lastVisitMicroArea: string | null;
    areaDivergence: boolean;
    lastVisitDate: string | null;
    lastVisitOutcome: string | null;
    lastVisitProfessional: string | null;
    territorialResponsible: null;
    territorialResponsibleNote: string;
    individualDate: string | null;
    householdDate: string | null;
    individualCurrent: boolean;
    householdCurrent: boolean;
    tracked: boolean;
    reasons: ActiveSearchReason[];
    careLines: CareLineCode[];
    primaryAction: ActiveSearchActionKind;
    primaryActionLabel: string;
  };

  const consolidated: BuiltRow[] = [];
  for (const row of rows) {
    const reasons: ActiveSearchReason[] = [];
    const personCareTags = careIndex?.byPerson.get(row.person) ?? [];
    const personPendingMap = pendingPracticesByPerson.get(row.person);
    const activeLines: CareLineCode[] = [];

    for (const tag of personCareTags) {
      if (tag.state !== "eligible_pending" && tag.state !== "eligible_partial") continue;
      activeLines.push(tag.code);
      const pendingIds = personPendingMap?.get(tag.code) ?? [];
      const pendingLabels = pendingIds
        .map(id => practiceLabelByKey.get(`${tag.code}:${id}`) ?? id)
        .slice(0, 4);
      const actionKind = classifyCareReasonAction({
        code: tag.code,
        pendingPracticeIds: pendingIds,
        teamType,
      });
      reasons.push({
        origin: "care",
        code: tag.code,
        label: CARE_LINE_SHORT_LABELS[tag.code],
        actionKind,
        detail: pendingLabels.length > 0
          ? `Pendente: ${pendingLabels.join(", ")}`
          : `Pontuação parcial/pendente (${tag.numerator}/${tag.denominator})`,
      });
    }

    const regArea = row.registry_micro_area;
    const visitArea = row.last_visit_micro_area;
    const areaDivergence = Boolean(regArea && visitArea && regArea !== visitArea);

    if (!row.individual_current || !row.household_current) {
      const missingParts = [
        !row.individual_date ? "CI ausente" : !row.individual_current ? "CI >24m" : null,
        !row.household_date ? "CDT ausente" : !row.household_current ? "CDT >24m" : null,
      ].filter(Boolean);
      reasons.push({
        origin: "registry",
        code: "CAD",
        label: "Cadastro Individual/Domiciliar",
        actionKind: "registry_review",
        detail: missingParts.join(" e "),
      });
    }

    if (areaDivergence) {
      reasons.push({
        origin: "registry",
        code: "CAD",
        label: "Divergência de microárea",
        actionKind: "registry_review",
        detail: `Cadastro na MA ${regArea}, última visita registrada na MA ${visitArea}`,
      });
    }

    if (row.individual_current && row.household_current && !row.tracked) {
      reasons.push({
        origin: "cvat",
        code: "CVAT",
        label: "Vínculo e Acompanhamento (CVAT)",
        actionKind: teamType === "76" ? "clinical_referral" : "visit",
        detail: teamType === "76"
          ? "Menos de 2 contatos elegíveis em 12m (eAP: encaminhar/orientar atendimento na unidade)"
          : "Menos de 2 contatos em 12m ou sem contato assistencial elegível",
      });
    }

    if (reasons.length === 0) continue;

    const primaryAction = selectPrimaryAction(reasons, teamType);
    consolidated.push({
      person: row.person,
      name: row.name,
      birthDate: row.birth_date,
      motherName: row.mother_name,
      registryMicroArea: regArea,
      lastVisitMicroArea: visitArea,
      areaDivergence,
      lastVisitDate: row.last_visit_date,
      lastVisitOutcome: outcomeLabel(row.last_visit_outcome),
      lastVisitProfessional: row.last_visit_professional,
      territorialResponsible: null,
      territorialResponsibleNote: "Microárea sem titular único atribuído automaticamente nesta fonte; profissional exibido abaixo refere-se somente à última visita.",
      individualDate: row.individual_date,
      householdDate: row.household_date,
      individualCurrent: row.individual_current,
      householdCurrent: row.household_current,
      tracked: row.tracked,
      reasons,
      careLines: activeLines,
      primaryAction,
      primaryActionLabel: ACTIVE_SEARCH_ACTION_LABELS[primaryAction],
    });
  }

  let store = getAcsTaskState();
  const keys = consolidated.map(item => store?.key([
    "acs-active-search/v1", input.cnes, input.ine, month, item.person,
  ].join("/")) ?? "");
  let taskStates: ReturnType<NonNullable<typeof store>["read"]> | undefined;
  try {
    taskStates = store && keys.length > 0 ? store.read(keys) : new Map();
  } catch {
    store = undefined;
  }

  const withTasks = consolidated.map((item, idx) => {
    const key = keys[idx];
    const state = key ? taskStates?.get(key) : undefined;
    const taskStatus: "uncreated" | AcsTaskStatus = !state ? "uncreated" : state.status;
    return {
      ...item,
      taskStatus,
      taskUpdatedAt: state?.updatedAt ?? null,
      taskToken: key && store ? store.handle(key) : null,
    };
  });

  const summary = {
    totalCitizens: withTasks.length,
    byAction: {
      visit: withTasks.filter(item => item.primaryAction === "visit").length,
      registry_review: withTasks.filter(item => item.primaryAction === "registry_review").length,
      clinical_referral: withTasks.filter(item => item.primaryAction === "clinical_referral").length,
      guidance: withTasks.filter(item => item.primaryAction === "guidance").length,
    },
    withAreaDivergence: withTasks.filter(item => item.areaDivergence).length,
    openTasks: withTasks.filter(item => item.taskStatus === "open").length,
    completedTasks: withTasks.filter(item => item.taskStatus === "completed").length,
  };

  const searchNorm = input.search?.toLowerCase();
  const filtered = withTasks.filter(item => {
    if (input.actionKind !== "all" && item.primaryAction !== input.actionKind) return false;
    if (input.source !== "all" && !item.reasons.some(r => r.origin === input.source)) return false;
    if (input.line !== "all" && !item.careLines.includes(input.line)) return false;
    if (input.area && (item.registryMicroArea ?? "unknown") !== input.area) return false;
    if (input.taskStatus !== "all" && item.taskStatus !== input.taskStatus) return false;
    if (searchNorm) {
      const hay = `${item.name} ${item.motherName ?? ""}`.toLowerCase();
      if (!hay.includes(searchNorm)) return false;
    }
    return true;
  });

  const pageSize = 30;
  const offset = (input.page - 1) * pageSize;
  const pageItems = filtered.slice(offset, offset + pageSize).map(({ person: _person, ...rest }) => rest);

  return {
    scope: { cnes: input.cnes, ine: input.ine, month, teamType, isEap: teamType === "76" },
    sourceThrough,
    careAuthorized: allowedCareLines.length > 0,
    careUnavailableLines: careIndex?.lineStatuses.filter(item => !item.available) ?? [],
    stateAvailable: Boolean(store),
    summary,
    page: input.page,
    total: filtered.length,
    hasNextPage: input.page < 500 && filtered.length > offset + pageSize,
    rows: pageItems,
  };
}

export function createOrUpdateActiveSearchTask(input: { token: string; status: AcsTaskStatus }) {
  const store = getAcsTaskState();
  if (!store) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "O armazenamento local de tarefas está indisponível." });
  }
  const updated = store.update(input.token, input.status);
  if (!updated) {
    throw new TRPCError({ code: "CONFLICT", message: "A lista de busca ativa precisa ser recarregada antes de criar ou alterar a tarefa." });
  }
  return updated;
}
