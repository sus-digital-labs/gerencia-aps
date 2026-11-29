import { TRPCError } from "@trpc/server";
import { CVAT_NOMINAL_CODES } from "@shared/aps-indicators";
import type { PecTeamScope } from "@shared/pec-scope";
import {
  CARE_LINE_CODES, TERRITORIAL_AXIS_LABELS, classifyTerritorialAxis,
  type CareLineCode, type CareLineFilter, type CareLineTag, type ClinicalEvidenceStatus,
  type CvatAxisSummary, type TerritorialAxisFilter, type TerritorialAxisState,
} from "@shared/territorial-classification";
import { queryPEC } from "../pec-db";
import { loadTeamCareClassification } from "./pec-care-classification";
import { competenceEnd } from "./pec-quality-source";
import { contactsByModelSql, territorialAggregateSql, territorialCtes } from "./pec-cvat-sql";

export type LocalCvatCode = (typeof CVAT_NOMINAL_CODES)[number];
export type TerritorialPopulation = {
  month: string;
  cutoff: string | null;
  candidates: number;
  linked: number;
  valid: number;
  complete: number;
  recent_individual: number;
  recent_household: number;
  recent_both: number;
  tracked: number | null;
  demographic: number | null;
};

const contributes: Record<LocalCvatCode, string> = {
  CVAT1: "r.individual IS NOT NULL",
  CVAT2: "r.household IS NOT NULL",
  CVAT3: "(r.individual >= r.renewal_start AND r.household >= r.renewal_start) IS TRUE",
  CVAT4: "t.person IS NOT NULL",
};

export async function loadPecTerritorialEvidence(scope: PecTeamScope, months: string[], withContacts: boolean) {
  const rows = await queryPEC<TerritorialPopulation>(
    territorialAggregateSql(withContacts), [scope.cnes, scope.ine, months], { setBased: true },
  );
  return { sourceThrough: rows[0]?.cutoff ?? null, byMonth: new Map(rows.map(row => [row.month, row])) };
}

export function territorialLocalMetric(row: TerritorialPopulation, code: LocalCvatCode, currentMonth: string) {
  if (row.month >= currentMonth || !row.cutoff || row.cutoff < competenceEnd(row.month)) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "O histórico do PEC local ainda não cobre o fechamento da competência." } as const;
  }
  if (row.linked === 0) {
    return { status: "NO_DATA", reason: "Sem população vinculada identificável no PEC para a unidade, equipe e mês." } as const;
  }
  const count = { CVAT1: row.valid, CVAT2: row.complete, CVAT3: row.recent_both, CVAT4: row.tracked }[code];
  if (count === null) {
    return { status: "MISSING_REQUIRED_CRITERIA", reason: "A fonte de contatos assistenciais não retornou o recorte." } as const;
  }
  const evidence = [{ label: "Pessoas vinculadas identificadas no PEC", value: row.linked }];
  if (code === "CVAT3") {
    evidence.push(
      { label: "MICI atualizado em até 24 meses", value: row.recent_individual },
      { label: "MICDT atualizado em até 24 meses", value: row.recent_household },
      { label: "MICI e MICDT atualizados", value: row.recent_both },
    );
  }
  if (code === "CVAT4" && row.demographic !== null) {
    evidence.push({ label: "Acompanhados com menos de 5 ou 60 anos ou mais", value: row.demographic });
  }
  return {
    status: "READY" as const,
    unit: "percent" as const,
    numerator: count,
    denominator: row.linked,
    value: 100 * count / row.linked,
    concept: null,
    excludedRecords: row.candidates - row.linked,
    evidence,
    limitation: code === "CVAT3"
      ? "A proporção mede pessoas com os dois modelos atualizados. A contagem de cada modelo aparece separadamente."
      : "Monitoramento sobre a população identificada e vinculada no PEC local. A nota federal usa a população de referência do Siaps.",
  };
}

export type CvatContributionRow = {
  /** Identificador do cidadão no PEC, só para abrir o detalhe da linha (rota nominal, auditada). */
  person: string;
  name: string;
  numerator: number;
  denominator: number;
  birthDate: string | null;
  motherName: string | null;
  microArea: string | null;
  priorityAge: boolean;
  individualDate: string | null;
  householdDate: string | null;
  individualCurrent: boolean;
  householdCurrent: boolean;
  contactsCount: number | null;
  lastContactDate: string | null;
  hasCareContact: boolean | null;
  territorialAxis: {
    code: TerritorialAxisState;
    label: string;
    tracked: boolean;
  };
  careLines: CareLineTag[];
  clinicalEvidence: ClinicalEvidenceStatus;
};

export async function loadCvatContributions(input: PecTeamScope & {
  code: LocalCvatCode; month: string; page: number; pageSize: number;
  currentMonth: string;
  contribution?: "counted" | "pending"; search?: string; area?: string;
  territorialFilter?: TerritorialAxisFilter;
  careLine?: CareLineFilter;
  allowedCareLines?: readonly CareLineCode[];
}) {
  const withContacts = true;
  const filter = input.contribution === undefined ? null : input.contribution === "counted";
  const areaSql = "COALESCE(NULLIF(btrim(r.micro_area), ''), NULLIF(btrim(c.nu_micro_area), ''))";
  const allowedLines = input.allowedCareLines ?? [];
  const careClassification = allowedLines.length > 0
    ? await loadTeamCareClassification({
      cnes: input.cnes,
      ine: input.ine,
      month: input.month,
      currentMonth: input.currentMonth,
      allowedLines,
    })
    : {
      byPerson: new Map<string, CareLineTag[]>(),
      rowsByLine: { C2: [], C3: [], C4: [], C5: [], C6: [], C7: [] },
      lineStatuses: CARE_LINE_CODES.map(code => ({ code, available: false, eligibleCount: 0, reason: "Perfil sem autorização clínica." })),
      idsByLine: { C2: [], C3: [], C4: [], C5: [], C6: [], C7: [] },
      withAnyCareIds: [] as string[],
      pendingCareIds: [] as string[],
      hasUnavailableLines: true,
    };

  const careLine = input.careLine ?? "all";
  let careIncludeActive = false;
  let careIncludeIds: string[] = [];
  let careExcludeActive = false;
  let careRequireCiMode: "all" | "with_ci" | "missing_ci" = "all";

  if (careLine === "with_care") {
    careIncludeActive = true;
    careIncludeIds = careClassification.withAnyCareIds;
  } else if (careLine === "pending_care") {
    careIncludeActive = true;
    careIncludeIds = careClassification.pendingCareIds;
  } else if (careLine === "only_territorial") {
    careExcludeActive = true;
    careRequireCiMode = "with_ci";
  } else if (careLine === "insufficient") {
    careExcludeActive = true;
    careRequireCiMode = "missing_ci";
  } else if (careLine !== "all" && (CARE_LINE_CODES as readonly string[]).includes(careLine)) {
    careIncludeActive = true;
    careIncludeIds = careClassification.idsByLine[careLine as CareLineCode] ?? [];
  }

  const terFilter = input.territorialFilter ?? "all";

  const rows = await queryPEC<{
    cutoff: string | null;
    total: number | null;
    scope_total: number | null;
    axis_tracked: number | null;
    axis_untracked: number | null;
    axis_outdated: number | null;
    with_care_count: number | null;
    pending_care_count: number | null;
    only_ter_ci_count: number | null;
    insufficient_ci_count: number | null;
    person: string | null;
    name: string | null;
    counted: boolean | null;
    tracked_flag: boolean | null;
    birth_date: string | null;
    mother_name: string | null;
    micro_area: string | null;
    priority_age: boolean | null;
    individual_date: string | null;
    household_date: string | null;
    individual_current: boolean | null;
    household_current: boolean | null;
    contacts_count: number | null;
    last_contact_date: string | null;
    has_care_contact: boolean | null;
  }>(`
    WITH ${territorialCtes(withContacts)},
    contact_summary AS (SELECT month, person, count(*)::int AS contacts, max(day) AS last_contact, bool_or(care) AS has_care FROM deduplicated_contacts GROUP BY month, person),
    base_scoped AS (
      SELECT COALESCE(NULLIF(btrim(c.no_social), ''), btrim(c.no_cidadao)) AS name,
        r.person, (${contributes[input.code]}) AS counted,
        (t.person IS NOT NULL) AS tracked_flag,
        c.dt_nascimento::date::text AS birth_date,
        nullif(btrim(c.no_mae), '') AS mother_name,
        ${areaSql} AS micro_area,
        r.demographic AS priority_age,
        CASE WHEN r.individual IS NOT NULL THEN to_char(to_date(r.individual::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS individual_date,
        CASE WHEN r.household IS NOT NULL THEN to_char(to_date(r.household::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS household_date,
        ((r.individual >= r.renewal_start) IS TRUE) AS individual_current,
        ((r.household >= r.renewal_start) IS TRUE) AS household_current,
        coalesce(cs.contacts, 0)::int AS contacts_count,
        CASE WHEN cs.last_contact IS NOT NULL THEN to_char(to_date(cs.last_contact::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS last_contact_date,
        coalesce(cs.has_care, false) AS has_care_contact
      FROM roster r JOIN tb_cidadao c ON c.co_seq_cidadao = r.person
      LEFT JOIN tracked t ON t.month = r.month AND t.person = r.person
      LEFT JOIN contact_summary cs ON cs.month = r.month AND cs.person = r.person
      WHERE (SELECT day FROM cutoff) >= $4
        AND ($7::boolean IS NULL OR (${contributes[input.code]}) = $7)
        AND ($8::text IS NULL OR strpos(lower(coalesce(c.no_social,'') || ' ' || coalesce(c.no_cidadao,'') || ' ' || coalesce(c.no_mae,'')), lower($8)) > 0)
        AND ($9::text IS NULL OR COALESCE(${areaSql}, 'unknown') = $9)
    ),
    scope_summary AS (
      SELECT
        count(*)::int AS scope_total,
        count(*) FILTER (WHERE individual_current AND household_current AND tracked_flag)::int AS axis_tracked,
        count(*) FILTER (WHERE individual_current AND household_current AND NOT tracked_flag)::int AS axis_untracked,
        count(*) FILTER (WHERE NOT individual_current OR NOT household_current)::int AS axis_outdated,
        count(*) FILTER (WHERE person = ANY($10::bigint[]))::int AS with_care_count,
        count(*) FILTER (WHERE person = ANY($11::bigint[]))::int AS pending_care_count,
        count(*) FILTER (WHERE NOT (person = ANY($10::bigint[])) AND individual_date IS NOT NULL)::int AS only_ter_ci_count,
        count(*) FILTER (WHERE NOT (person = ANY($10::bigint[])) AND individual_date IS NULL)::int AS insufficient_ci_count
      FROM base_scoped
    ),
    filtered AS (
      SELECT * FROM base_scoped
      WHERE (
        $12::text = 'all'
        OR ($12::text = 'tracked' AND individual_current AND household_current AND tracked_flag)
        OR ($12::text = 'untracked' AND individual_current AND household_current AND NOT tracked_flag)
        OR ($12::text = 'outdated' AND (NOT individual_current OR NOT household_current))
      )
        AND (NOT $13::boolean OR person = ANY($14::bigint[]))
        AND (NOT $15::boolean OR NOT (person = ANY($10::bigint[])))
        AND ($16::text = 'all' OR ($16::text = 'with_ci' AND individual_date IS NOT NULL) OR ($16::text = 'missing_ci' AND individual_date IS NULL))
    ), total_count AS (
      SELECT count(*)::int AS total FROM filtered
    ), page_rows AS (
      SELECT * FROM filtered ORDER BY name, person LIMIT $5 OFFSET $6
    )
    SELECT cutoff.day AS cutoff, total_count.total,
      ss.scope_total, ss.axis_tracked, ss.axis_untracked, ss.axis_outdated,
      ss.with_care_count, ss.pending_care_count, ss.only_ter_ci_count, ss.insufficient_ci_count,
      page_rows.person::text AS person, page_rows.name, page_rows.counted, page_rows.tracked_flag,
      page_rows.birth_date, page_rows.mother_name, page_rows.micro_area, page_rows.priority_age,
      page_rows.individual_date, page_rows.household_date, page_rows.individual_current, page_rows.household_current,
      page_rows.contacts_count, page_rows.last_contact_date, page_rows.has_care_contact
    FROM cutoff CROSS JOIN scope_summary ss CROSS JOIN total_count LEFT JOIN page_rows ON true ORDER BY page_rows.name, page_rows.person
  `, [
    input.cnes,
    input.ine,
    [input.month],
    competenceEnd(input.month),
    input.pageSize + 1,
    (input.page - 1) * input.pageSize,
    filter,
    input.search || null,
    input.area || null,
    careClassification.withAnyCareIds,
    careClassification.pendingCareIds,
    terFilter,
    careIncludeActive,
    careIncludeIds,
    careExcludeActive,
    careRequireCiMode,
  ], { setBased: true });
  const sourceThrough = rows[0]?.cutoff ?? null;
  if (!sourceThrough || sourceThrough < competenceEnd(input.month)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A cópia do PEC ainda não cobre toda a competência." });
  }
  const hasAuthorizedCare = allowedLines.length > 0;
  const people: CvatContributionRow[] = rows.flatMap(row => {
    if (row.name === null) return [];
    const person = String(row.person);
    const individualCurrent = Boolean(row.individual_current);
    const householdCurrent = Boolean(row.household_current);
    const tracked = Boolean(row.tracked_flag);
    const terCode = classifyTerritorialAxis({ individualCurrent, householdCurrent, tracked });
    const tags = careClassification.byPerson.get(person) ?? [];
    const clinicalEvidence: ClinicalEvidenceStatus = !hasAuthorizedCare
      ? "source_unavailable"
      : tags.length > 0
        ? "verified_lines"
        : careClassification.hasUnavailableLines
          ? "source_unavailable"
          : row.individual_date === null
            ? "insufficient_evidence_missing_ci"
            : "no_observed_line_with_ci";
    return [{
      person,
      name: row.name,
      numerator: row.counted ? 1 : 0,
      denominator: 1,
      birthDate: row.birth_date,
      motherName: row.mother_name,
      microArea: row.micro_area,
      priorityAge: Boolean(row.priority_age),
      individualDate: row.individual_date,
      householdDate: row.household_date,
      individualCurrent,
      householdCurrent,
      contactsCount: row.contacts_count ?? 0,
      lastContactDate: row.last_contact_date ?? null,
      hasCareContact: Boolean(row.has_care_contact),
      territorialAxis: {
        code: terCode,
        label: TERRITORIAL_AXIS_LABELS[terCode],
        tracked,
      },
      careLines: tags,
      clinicalEvidence,
    }];
  });
  const first = rows[0];
  const byLine = Object.fromEntries(
    CARE_LINE_CODES.map(code => [code, careClassification.idsByLine[code]?.length ?? 0]),
  ) as Record<CareLineCode, number>;
  const rawScopeTotal = Number(first?.scope_total ?? 0);
  const rawWithCare = Number(first?.with_care_count ?? 0);
  const rawOnlyTerCi = Number(first?.only_ter_ci_count ?? 0);
  const rawInsufficientCi = Number(first?.insufficient_ci_count ?? 0);
  const partialOrBlocked = !hasAuthorizedCare || careClassification.hasUnavailableLines;
  const undeterminedDueToSource = !hasAuthorizedCare
    ? rawScopeTotal
    : careClassification.hasUnavailableLines
      ? Math.max(0, rawScopeTotal - rawWithCare)
      : 0;
  const axisSummary: CvatAxisSummary = {
    totalInScope: rawScopeTotal,
    axisA: {
      updatedTracked: Number(first?.axis_tracked ?? 0),
      updatedUntracked: Number(first?.axis_untracked ?? 0),
      outdatedIncomplete: Number(first?.axis_outdated ?? 0),
    },
    axisB: {
      authorized: hasAuthorizedCare,
      withCareLine: hasAuthorizedCare ? rawWithCare : 0,
      withPendingCareLine: hasAuthorizedCare ? Number(first?.pending_care_count ?? 0) : 0,
      withoutObservedCareLineWithCi: partialOrBlocked ? 0 : rawOnlyTerCi,
      insufficientCiEvidence: !hasAuthorizedCare ? 0 : rawInsufficientCi,
      undeterminedDueToSource,
      byLine,
      unavailableLines: careClassification.lineStatuses.filter(item => !item.available),
    },
  };
  return {
    sourceThrough,
    rows: people.slice(0, input.pageSize),
    page: input.page,
    total: Number(rows[0]?.total ?? 0),
    hasNextPage: input.page < 500 && people.length > input.pageSize,
    axisSummary,
  };
}

/** Tipos de registro que contam para o acompanhamento (CVAT4), na ordem em que aparecem no detalhe. */
export const CVAT_CONTACT_MODELS = [
  { model: "MIVDT", label: "Visita domiciliar do ACS" },
  { model: "MIAI", label: "Atendimento individual" },
  { model: "MIAOI", label: "Atendimento odontológico" },
  { model: "MIAC", label: "Atividade coletiva" },
  { model: "MIMCA", label: "Marcadores de consumo alimentar" },
  { model: "MIV", label: "Vacinação" },
  { model: "MIP", label: "Procedimento" },
] as const;

export type CvatPersonDetail = {
  sourceThrough: string;
  inRoster: boolean;
  priorityAge: boolean;
  microArea: string | null;
  individual: { date: string | null; current: boolean };
  household: { date: string | null; current: boolean };
  criteria: { code: LocalCvatCode; met: boolean }[];
  contacts: { model: string; label: string; count: number; lastDate: string | null; care: boolean }[];
  totalContacts: number;
  lastContactDate: string | null;
  daysSinceLastContact: number | null;
};

const keyDate = (value: string | number | null) => value === null ? null : `${String(value).slice(0, 4)}-${String(value).slice(4, 6)}-${String(value).slice(6, 8)}`;

/**
 * Detalhe de uma linha da lista do CVAT: os quatro critérios, as datas e a situação dos cadastros e os contatos por
 * tipo, com o mesmo cálculo e o mesmo recorte de equipe e competência da lista.
 */
export async function loadCvatPersonDetail(input: PecTeamScope & { month: string; person: string }): Promise<CvatPersonDetail> {
  const rows = await queryPEC<{
    cutoff: string | null; in_roster: boolean | null; priority_age: boolean | null; micro_area: string | null;
    individual: string | null; household: string | null; individual_current: boolean | null; household_current: boolean | null;
    tracked: boolean | null; model: string | null; contacts: number | null; last_day: string | null; care: boolean | null;
  }>(`
    WITH ${territorialCtes(true, "$4")}, ${contactsByModelSql},
    person_row AS (
      SELECT r.person, r.demographic, r.individual, r.household,
        ((r.individual >= r.renewal_start) IS TRUE) AS individual_current,
        ((r.household >= r.renewal_start) IS TRUE) AS household_current,
        COALESCE(NULLIF(btrim(r.micro_area), ''), NULLIF(btrim(c.nu_micro_area), '')) AS micro_area,
        EXISTS (SELECT 1 FROM tracked t WHERE t.person = r.person) AS tracked
      FROM roster r JOIN tb_cidadao c ON c.co_seq_cidadao = r.person
    )
    SELECT cutoff.day AS cutoff, (p.person IS NOT NULL) AS in_roster, p.demographic AS priority_age, p.micro_area,
      p.individual::text AS individual, p.household::text AS household, p.individual_current, p.household_current, p.tracked,
      m.model, m.contacts, m.last_day::text AS last_day, m.care
    FROM cutoff LEFT JOIN person_row p ON true LEFT JOIN contacts_by_model m ON p.person IS NOT NULL
  `, [input.cnes, input.ine, [input.month], input.person], { setBased: true });
  const first = rows[0];
  const sourceThrough = first?.cutoff ?? null;
  if (!sourceThrough || sourceThrough < competenceEnd(input.month)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A cópia do PEC ainda não cobre toda a competência." });
  }
  if (!first?.in_roster) throw new TRPCError({ code: "NOT_FOUND", message: "Este cidadão não está na população da equipe nesta competência." });
  const byModel = new Map(rows.filter(row => row.model).map(row => [row.model!, row]));
  const contacts = CVAT_CONTACT_MODELS.map(({ model, label }) => {
    const row = byModel.get(model);
    return { model, label, count: row?.contacts ?? 0, lastDate: keyDate(row?.last_day ?? null), care: Boolean(row?.care) };
  });
  const lastContactDate = contacts.map(item => item.lastDate).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  const reference = competenceEnd(input.month);
  const individualCurrent = Boolean(first.individual_current);
  const householdCurrent = Boolean(first.household_current);
  return {
    sourceThrough,
    inRoster: true,
    priorityAge: Boolean(first.priority_age),
    microArea: first.micro_area,
    individual: { date: keyDate(first.individual), current: individualCurrent },
    household: { date: keyDate(first.household), current: householdCurrent },
    criteria: [
      { code: "CVAT1", met: first.individual !== null },
      { code: "CVAT2", met: first.household !== null },
      { code: "CVAT3", met: individualCurrent && householdCurrent },
      { code: "CVAT4", met: Boolean(first.tracked) },
    ],
    contacts,
    totalContacts: contacts.reduce((sum, item) => sum + item.count, 0),
    lastContactDate,
    daysSinceLastContact: lastContactDate ? Math.max(0, Math.floor((Date.parse(reference) - Date.parse(lastContactDate)) / 86_400_000)) : null,
  };
}
