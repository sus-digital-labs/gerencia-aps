import { z } from "zod";
import { pecTeamScopeSchema, type PecTeamScope } from "@shared/pec-scope";
import { loadPecFreshness, type PecFreshness } from "./freshness";
import { queryPEC } from "./pec-db";
import { requireActiveTeam } from "./pec-directory";

export const QUALITY_LIST_KINDS = [
  "search",
  "duplicates",
  "missing-cpf",
  "deaths",
  "no-team",
  "invalid-team",
  "last-attendance",
  "post-death",
  "area-divergence",
  "age-calculator",
] as const;
export type QualityListKind = (typeof QUALITY_LIST_KINDS)[number];

export const qualityRequestSchema = pecTeamScopeSchema;
export const qualityListRequestSchema = pecTeamScopeSchema.extend({
  kind: z.enum(QUALITY_LIST_KINDS),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(10).max(500).default(50),
  term: z.string().trim().max(120).optional(),
  area: z.string().regex(/^(?:\d{2}|FA|unknown)$/).optional(),
  sex: z.enum(["all", "M", "F"]).default("all"),
  minAge: z.coerce.number().int().min(0).max(130).optional(),
  maxAge: z.coerce.number().int().min(0).max(130).optional(),
  daysWithoutAttendance: z.coerce.number().int().min(1).max(3650).default(365),
}).refine(
  input => input.kind === "search" ? (input.term?.length ?? 0) >= 3 : true,
  { message: "Informe ao menos 3 caracteres para pesquisar na base." },
).refine(
  input => (input.minAge ?? 0) <= (input.maxAge ?? 130),
  { message: "A idade mínima deve ser menor ou igual à máxima." },
);

export type QualityListRequest = z.infer<typeof qualityListRequestSchema>;

export type QualityRow = {
  name: string | null;
  area: string | null;
  lastVisitArea?: string | null;
  teamIne?: string | null;
  sex: "M" | "F" | null;
  age: number | null;
  birthDate: string | null;
  active: boolean;
  deceased: boolean;
  hasCpf: boolean;
  hasCns: boolean;
  deathDate: string | null;
  lastEventDate?: string | null;
  eventType?: string | null;
  lastAttendanceDate?: string | null;
  daysSinceAttendance?: number | null;
  ciDate?: string | null;
  cdtDate?: string | null;
  documentKind: "CPF" | "CNS" | null;
  duplicateGroup: number | null;
  groupSize: number | null;
};

export type QualitySummary = {
  activePeople: number;
  missingCpf: number;
  missingCns: number;
  withoutDocument: number;
  duplicateCpfGroups: number;
  duplicateCnsGroups: number;
  markedDeceased: number;
  missingDeathDate: number;
  noTeam: number;
  invalidTeam: number;
  postDeath: number;
  areaDivergence: number;
  withoutRecentAttendance365d: number;
  ciCdtCompleteness: {
    withCi: number;
    currentCi24m: number;
    withCdt: number;
    currentCdt24m: number;
  };
  ages: { band: string; people: number }[];
  asOf: string;
  freshness: PecFreshness | null;
};

const normMicroArea = (col: string) => `CASE
  WHEN NULLIF(btrim(${col}), '') IS NULL THEN NULL
  WHEN upper(btrim(${col})) = 'FA' THEN 'FA'
  WHEN btrim(${col}) ~ '^[0-9]{1,2}$' THEN lpad(btrim(${col}), 2, '0')
  ELSE 'unknown'
END`;

// Scope current links once per person. Preserve death exits for the separate
// status ledger, without counting them in the active population.
const qualitySource = `
  scoped_links AS (
    SELECT v.co_cidadao AS person,
      bool_or(v.st_saida_cadastro_obito=1) AS death_exit,
      bool_or(v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0) AS current_link
    FROM tb_cidadao_vinculacao_equipe v
    WHERE v.nu_cnes=$1 AND v.nu_ine=$2 AND
      (v.st_saida_cadastro_obito=1 OR (v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0))
    GROUP BY v.co_cidadao
  ), people AS (
    SELECT r.person,
      coalesce(nullif(btrim(c.no_social),''),nullif(btrim(c.no_cidadao),'')) AS name,
      c.no_cidadao AS civil_name,
      ${normMicroArea("c.nu_micro_area")} AS area,
      nullif(btrim(c.nu_cpf),'') AS cpf, nullif(btrim(c.nu_cns),'') AS cns,
      CASE
        WHEN upper(btrim(coalesce(c.no_sexo, ''))) LIKE 'M%' THEN 'M'
        WHEN upper(btrim(coalesce(c.no_sexo, ''))) LIKE 'F%' THEN 'F'
        ELSE NULL
      END AS sex,
      c.dt_nascimento::date::text AS birth_date,
      r.current_link AND c.st_ativo=1 AND c.st_ativo_para_exibicao=1
        AND c.st_faleceu=0 AND c.dt_obito IS NULL AND r.death_exit IS NOT TRUE AS active,
      (r.death_exit OR c.st_faleceu=1 OR c.dt_obito IS NOT NULL) IS TRUE AS deceased,
      c.dt_obito AS death_date,
      CASE WHEN c.dt_nascimento <= current_date
        THEN extract(YEAR FROM age(current_date,c.dt_nascimento))::integer END AS age
    FROM scoped_links r JOIN tb_cidadao c ON c.co_seq_cidadao=r.person
  ), duplicate_documents AS (
    SELECT doc.kind, doc.value, count(*)::integer AS members,
      dense_rank() OVER (PARTITION BY doc.kind ORDER BY doc.value)::integer AS group_number
    FROM people p
    CROSS JOIN LATERAL (VALUES ('CPF', p.cpf, '^[0-9]{11}$'), ('CNS', p.cns, '^[0-9]{15}$'))
      AS doc(kind,value,pattern)
    WHERE p.active AND doc.value ~ doc.pattern
    GROUP BY doc.kind, doc.value HAVING count(*) > 1
  )
`;

const postDeathCte = `
  post_death_events AS (
    SELECT DISTINCT ON (p.person)
      p.person,
      to_char(to_date(ev.day::text, 'YYYYMMDD'), 'YYYY-MM-DD') AS last_event_date,
      ev.kind AS event_type
    FROM people p
    JOIN tb_fat_cidadao_pec cp ON cp.co_cidadao = p.person
    JOIN LATERAL (
      SELECT f.co_dim_tempo AS day, 'Atendimento individual'::text AS kind
      FROM tb_fat_atendimento_individual f
      WHERE f.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
        AND p.death_date IS NOT NULL
        AND f.co_dim_tempo > to_char(p.death_date::date, 'YYYYMMDD')::integer
        AND f.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer
      UNION ALL
      SELECT v.co_dim_tempo AS day, 'Visita domiciliar'::text AS kind
      FROM tb_fat_visita_domiciliar v
      WHERE v.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
        AND p.death_date IS NOT NULL
        AND v.co_dim_tempo > to_char(p.death_date::date, 'YYYYMMDD')::integer
        AND v.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer
    ) ev ON true
    WHERE p.deceased AND p.death_date IS NOT NULL
    ORDER BY p.person, ev.day DESC
  )
`;

const areaDivergenceCte = `
  area_divergences AS (
    SELECT DISTINCT ON (p.person)
      p.person,
      ${normMicroArea("v.nu_micro_area")} AS last_visit_area
    FROM people p
    JOIN tb_fat_cidadao_pec cp ON cp.co_cidadao = p.person
    JOIN tb_fat_visita_domiciliar v ON v.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
    WHERE p.active AND p.area IS NOT NULL AND p.area <> 'unknown'
      AND v.co_dim_tempo >= to_char((current_date - interval '12 months')::date, 'YYYYMMDD')::integer
      AND NULLIF(btrim(v.nu_micro_area), '') IS NOT NULL
    ORDER BY p.person, v.co_dim_tempo DESC, v.co_seq_fat_visita_domiciliar DESC
  )
`;

const lastAttendanceCte = `
  last_attendance_rows AS (
    SELECT p.person,
      max(ev.day) AS last_day
    FROM people p
    JOIN tb_fat_cidadao_pec cp ON cp.co_cidadao = p.person
    LEFT JOIN LATERAL (
      SELECT max(f.co_dim_tempo) AS day
      FROM tb_fat_atendimento_individual f
      WHERE f.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
        AND f.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer
      UNION ALL
      SELECT max(o.co_dim_tempo) AS day
      FROM tb_fat_atendimento_odonto o
      WHERE o.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
        AND o.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer
    ) ev ON true
    WHERE p.active
    GROUP BY p.person
  )
`;

export async function loadQuality(scope: PecTeamScope): Promise<QualitySummary> {
  const team = await requireActiveTeam(scope);
  type RawSummary = Omit<QualitySummary, "freshness" | "ciCdtCompleteness"> & {
    withCi: number;
    currentCi24m: number;
    withCdt: number;
    currentCdt24m: number;
  };
  const [summaryRows, freshness] = await Promise.all([
    queryPEC<RawSummary>(`
      WITH ${qualitySource},
      ${postDeathCte},
      ${areaDivergenceCte},
      ${lastAttendanceCte},
      bands(rank, band, first_age, last_age) AS (
        VALUES (1,'0 a 4 anos',0,4), (2,'5 a 11 anos',5,11), (3,'12 a 17 anos',12,17),
          (4,'18 a 39 anos',18,39), (5,'40 a 59 anos',40,59), (6,'60 anos ou mais',60,NULL),
          (7,'Sem nascimento válido',NULL,NULL)
      ), age_counts AS (
        SELECT b.rank, b.band, count(p.person)::integer AS people
        FROM bands b LEFT JOIN people p ON p.active AND (
          (b.first_age IS NULL AND p.age IS NULL) OR
          (p.age >= b.first_age AND (b.last_age IS NULL OR p.age <= b.last_age))
        )
        GROUP BY b.rank, b.band
      ),
      ci_cdt AS (
        SELECT p.person,
          (SELECT max(ci.co_dim_tempo) FROM tb_fat_cidadao_pec cp JOIN tb_fat_cad_individual ci ON ci.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
            WHERE cp.co_cidadao = p.person AND ci.st_recusa_cadastro = 0 AND ci.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer) AS ci_day,
          (SELECT max(d.co_dim_tempo) FROM tb_fat_cidadao_pec cp
            JOIN tb_fat_cad_dom_familia df ON df.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec AND df.st_recusa_cadastro = 0 AND df.st_mudou = 0
            JOIN tb_fat_cad_domiciliar d ON d.co_seq_fat_cad_domiciliar = df.co_fat_cad_domiciliar AND d.st_recusa_cadastro = 0
            WHERE cp.co_cidadao = p.person AND d.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::integer) AS cdt_day
        FROM people p
        WHERE p.active
      ),
      extra_checks AS (
        SELECT
          (SELECT count(*)::integer FROM tb_cidadao c
            WHERE c.st_ativo = 1 AND c.st_ativo_para_exibicao = 1 AND c.st_faleceu = 0 AND c.dt_obito IS NULL
              AND nullif(btrim(c.no_cidadao), '') IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM tb_cidadao_vinculacao_equipe v WHERE v.co_cidadao = c.co_seq_cidadao AND v.st_saida_cadastro_obito = 0 AND v.st_saida_cadastro_territorio = 0)) AS no_team,
          (SELECT count(*)::integer FROM tb_cidadao_vinculacao_equipe v
            JOIN tb_cidadao c ON c.co_seq_cidadao = v.co_cidadao
            WHERE v.nu_cnes = $1 AND v.st_saida_cadastro_obito = 0 AND v.st_saida_cadastro_territorio = 0
              AND c.st_ativo = 1 AND c.st_ativo_para_exibicao = 1 AND c.st_faleceu = 0 AND c.dt_obito IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM tb_equipe e JOIN tb_unidade_saude u ON u.co_seq_unidade_saude = e.co_unidade_saude
                WHERE u.nu_cnes = v.nu_cnes AND e.nu_ine = v.nu_ine AND e.st_ativo = 1 AND u.st_ativo = 1
              )) AS invalid_team,
          (SELECT count(*)::integer FROM post_death_events) AS post_death,
          (SELECT count(*)::integer FROM area_divergences ad JOIN people p ON p.person = ad.person WHERE ad.last_visit_area <> p.area) AS area_divergence,
          (SELECT count(*)::integer FROM last_attendance_rows WHERE last_day IS NULL OR to_date(last_day::text, 'YYYYMMDD') <= (current_date - interval '365 days')::date) AS without_att_365,
          (SELECT count(*) FILTER (WHERE ci_day IS NOT NULL)::integer FROM ci_cdt) AS with_ci,
          (SELECT count(*) FILTER (WHERE ci_day IS NOT NULL AND to_date(ci_day::text, 'YYYYMMDD') >= (current_date - interval '24 months')::date)::integer FROM ci_cdt) AS current_ci_24m,
          (SELECT count(*) FILTER (WHERE cdt_day IS NOT NULL)::integer FROM ci_cdt) AS with_cdt,
          (SELECT count(*) FILTER (WHERE cdt_day IS NOT NULL AND to_date(cdt_day::text, 'YYYYMMDD') >= (current_date - interval '24 months')::date)::integer FROM ci_cdt) AS current_cdt_24m
      )
      SELECT count(*) FILTER (WHERE active)::integer AS "activePeople",
        count(*) FILTER (WHERE active AND cpf IS NULL)::integer AS "missingCpf",
        count(*) FILTER (WHERE active AND cns IS NULL)::integer AS "missingCns",
        count(*) FILTER (WHERE active AND cpf IS NULL AND cns IS NULL)::integer AS "withoutDocument",
        (SELECT count(*)::integer FROM duplicate_documents WHERE kind='CPF') AS "duplicateCpfGroups",
        (SELECT count(*)::integer FROM duplicate_documents WHERE kind='CNS') AS "duplicateCnsGroups",
        count(*) FILTER (WHERE deceased)::integer AS "markedDeceased",
        count(*) FILTER (WHERE deceased AND death_date IS NULL)::integer AS "missingDeathDate",
        ec.no_team AS "noTeam",
        ec.invalid_team AS "invalidTeam",
        ec.post_death AS "postDeath",
        ec.area_divergence AS "areaDivergence",
        ec.without_att_365 AS "withoutRecentAttendance365d",
        ec.with_ci AS "withCi",
        ec.current_ci_24m AS "currentCi24m",
        ec.with_cdt AS "withCdt",
        ec.current_cdt_24m AS "currentCdt24m",
        (SELECT json_agg(json_build_object('band',band,'people',people) ORDER BY rank) FROM age_counts) AS ages,
        current_date::text AS "asOf"
      FROM people CROSS JOIN extra_checks ec
      GROUP BY ec.no_team, ec.invalid_team, ec.post_death, ec.area_divergence, ec.without_att_365, ec.with_ci, ec.current_ci_24m, ec.with_cdt, ec.current_cdt_24m
    `, [team.cnes, team.ine]),
    loadPecFreshness().catch(() => null),
  ]);

  const row = summaryRows[0];
  if (!row) {
    return {
      activePeople: 0, missingCpf: 0, missingCns: 0, withoutDocument: 0,
      duplicateCpfGroups: 0, duplicateCnsGroups: 0, markedDeceased: 0, missingDeathDate: 0,
      noTeam: 0, invalidTeam: 0, postDeath: 0, areaDivergence: 0, withoutRecentAttendance365d: 0,
      ciCdtCompleteness: { withCi: 0, currentCi24m: 0, withCdt: 0, currentCdt24m: 0 },
      ages: [], asOf: new Date().toISOString().slice(0, 10), freshness,
    };
  }
  const { withCi, currentCi24m, withCdt, currentCdt24m, ...rest } = row;
  return {
    ...rest,
    ciCdtCompleteness: { withCi, currentCi24m, withCdt, currentCdt24m },
    freshness,
  };
}

// Use the same matching for the displayed/social and civil names. Numeric
// queries require the complete identifier, which is never returned.
const normalized = (value: string) =>
  `translate(lower(${value}),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;

export async function loadQualityList(input: QualityListRequest) {
  const team = await requireActiveTeam(input);
  const { kind, page, pageSize, term = "", area, sex, minAge, maxAge, daysWithoutAttendance } = input;
  const candidate = term.replace(/[.\s-]/g, "");
  const document = /^[0-9]+$/.test(candidate) ? candidate : null;
  const offset = (page - 1) * pageSize;

  let rows: QualityRow[];
  if (kind === "no-team") {
    rows = await queryPEC<QualityRow>(`
      SELECT coalesce(nullif(btrim(c.no_social),''), nullif(btrim(c.no_cidadao),'')) AS name,
        ${normMicroArea("c.nu_micro_area")} AS area,
        CASE WHEN upper(btrim(coalesce(c.no_sexo,''))) LIKE 'M%' THEN 'M' WHEN upper(btrim(coalesce(c.no_sexo,''))) LIKE 'F%' THEN 'F' END AS sex,
        CASE WHEN c.dt_nascimento <= current_date THEN extract(YEAR FROM age(current_date, c.dt_nascimento))::integer END AS age,
        c.dt_nascimento::date::text AS "birthDate",
        true AS active, false AS deceased,
        c.nu_cpf IS NOT NULL AS "hasCpf", c.nu_cns IS NOT NULL AS "hasCns",
        NULL::text AS "deathDate", NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM tb_cidadao c
      WHERE c.st_ativo = 1 AND c.st_ativo_para_exibicao = 1 AND c.st_faleceu = 0 AND c.dt_obito IS NULL
        AND nullif(btrim(c.no_cidadao), '') IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM tb_cidadao_vinculacao_equipe v WHERE v.co_cidadao = c.co_seq_cidadao AND v.st_saida_cadastro_obito = 0 AND v.st_saida_cadastro_territorio = 0)
        AND ($1::text IS NULL OR COALESCE(${normMicroArea("c.nu_micro_area")}, 'unknown') = $1)
        AND ($2::text = '' OR strpos(${normalized("coalesce(c.no_social,'') || ' ' || coalesce(c.no_cidadao,'')")}, ${normalized("$2::text")}) > 0)
      ORDER BY name, c.co_seq_cidadao
      LIMIT $3 OFFSET $4
    `, [area ?? null, term, pageSize + 1, offset]);
  } else if (kind === "invalid-team") {
    rows = await queryPEC<QualityRow>(`
      SELECT coalesce(nullif(btrim(c.no_social),''), nullif(btrim(c.no_cidadao),'')) AS name,
        ${normMicroArea("c.nu_micro_area")} AS area,
        v.nu_ine AS "teamIne",
        CASE WHEN upper(btrim(coalesce(c.no_sexo,''))) LIKE 'M%' THEN 'M' WHEN upper(btrim(coalesce(c.no_sexo,''))) LIKE 'F%' THEN 'F' END AS sex,
        CASE WHEN c.dt_nascimento <= current_date THEN extract(YEAR FROM age(current_date, c.dt_nascimento))::integer END AS age,
        c.dt_nascimento::date::text AS "birthDate",
        true AS active, false AS deceased,
        c.nu_cpf IS NOT NULL AS "hasCpf", c.nu_cns IS NOT NULL AS "hasCns",
        NULL::text AS "deathDate", NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM tb_cidadao_vinculacao_equipe v
      JOIN tb_cidadao c ON c.co_seq_cidadao = v.co_cidadao
      WHERE v.nu_cnes = $1 AND v.st_saida_cadastro_obito = 0 AND v.st_saida_cadastro_territorio = 0
        AND c.st_ativo = 1 AND c.st_ativo_para_exibicao = 1 AND c.st_faleceu = 0 AND c.dt_obito IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM tb_equipe e JOIN tb_unidade_saude u ON u.co_seq_unidade_saude = e.co_unidade_saude
          WHERE u.nu_cnes = v.nu_cnes AND e.nu_ine = v.nu_ine AND e.st_ativo = 1 AND u.st_ativo = 1
        )
        AND ($2::text IS NULL OR COALESCE(${normMicroArea("c.nu_micro_area")}, 'unknown') = $2)
        AND ($3::text = '' OR strpos(${normalized("coalesce(c.no_social,'') || ' ' || coalesce(c.no_cidadao,'')")}, ${normalized("$3::text")}) > 0)
      ORDER BY v.nu_ine, name, c.co_seq_cidadao
      LIMIT $4 OFFSET $5
    `, [team.cnes, area ?? null, term, pageSize + 1, offset]);
  } else if (kind === "post-death") {
    rows = await queryPEC<QualityRow>(`
      WITH ${qualitySource}, ${postDeathCte}
      SELECT p.name, p.area, p.sex, p.age, p.birth_date AS "birthDate",
        false AS active, true AS deceased,
        p.cpf IS NOT NULL AS "hasCpf", p.cns IS NOT NULL AS "hasCns",
        p.death_date::text AS "deathDate",
        pd.last_event_date AS "lastEventDate",
        pd.event_type AS "eventType",
        NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM people p
      JOIN post_death_events pd ON pd.person = p.person
      WHERE ($3::text = '' OR strpos(${normalized("p.name")}, ${normalized("$3::text")}) > 0)
      ORDER BY pd.last_event_date DESC, p.name, p.person
      LIMIT $4 OFFSET $5
    `, [team.cnes, team.ine, term, pageSize + 1, offset]);
  } else if (kind === "area-divergence") {
    rows = await queryPEC<QualityRow>(`
      WITH ${qualitySource}, ${areaDivergenceCte}
      SELECT p.name, p.area, ad.last_visit_area AS "lastVisitArea",
        p.sex, p.age, p.birth_date AS "birthDate",
        true AS active, false AS deceased,
        p.cpf IS NOT NULL AS "hasCpf", p.cns IS NOT NULL AS "hasCns",
        NULL::text AS "deathDate",
        NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM people p
      JOIN area_divergences ad ON ad.person = p.person
      WHERE ad.last_visit_area <> p.area
        AND ($3::text IS NULL OR COALESCE(p.area, 'unknown') = $3)
        AND ($4::text = '' OR strpos(${normalized("p.name")}, ${normalized("$4::text")}) > 0)
      ORDER BY p.area, p.name, p.person
      LIMIT $5 OFFSET $6
    `, [team.cnes, team.ine, area ?? null, term, pageSize + 1, offset]);
  } else if (kind === "last-attendance") {
    rows = await queryPEC<QualityRow>(`
      WITH ${qualitySource}, ${lastAttendanceCte}
      SELECT p.name, p.area, p.sex, p.age, p.birth_date AS "birthDate",
        true AS active, false AS deceased,
        p.cpf IS NOT NULL AS "hasCpf", p.cns IS NOT NULL AS "hasCns",
        NULL::text AS "deathDate",
        CASE WHEN la.last_day IS NOT NULL THEN to_char(to_date(la.last_day::text, 'YYYYMMDD'), 'YYYY-MM-DD') END AS "lastAttendanceDate",
        CASE WHEN la.last_day IS NOT NULL THEN (current_date - to_date(la.last_day::text, 'YYYYMMDD'))::int ELSE NULL END AS "daysSinceAttendance",
        NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM people p
      JOIN last_attendance_rows la ON la.person = p.person
      WHERE (la.last_day IS NULL OR (current_date - to_date(la.last_day::text, 'YYYYMMDD'))::int >= $3)
        AND ($4::text IS NULL OR COALESCE(p.area, 'unknown') = $4)
        AND ($5::text = '' OR strpos(${normalized("p.name")}, ${normalized("$5::text")}) > 0)
      ORDER BY la.last_day ASC NULLS FIRST, p.name, p.person
      LIMIT $6 OFFSET $7
    `, [team.cnes, team.ine, daysWithoutAttendance, area ?? null, term, pageSize + 1, offset]);
  } else if (kind === "age-calculator") {
    rows = await queryPEC<QualityRow>(`
      WITH ${qualitySource}
      SELECT p.name, p.area, p.sex, p.age, p.birth_date AS "birthDate",
        true AS active, false AS deceased,
        p.cpf IS NOT NULL AS "hasCpf", p.cns IS NOT NULL AS "hasCns",
        NULL::text AS "deathDate",
        NULL::text AS "documentKind", NULL::int AS "duplicateGroup", NULL::int AS "groupSize"
      FROM people p
      WHERE p.active
        AND ($3::text = 'all' OR p.sex = $3)
        AND ($4::int IS NULL OR (p.age IS NOT NULL AND p.age >= $4))
        AND ($5::int IS NULL OR (p.age IS NOT NULL AND p.age <= $5))
        AND ($6::text IS NULL OR COALESCE(p.area, 'unknown') = $6)
        AND ($7::text = '' OR strpos(${normalized("p.name")}, ${normalized("$7::text")}) > 0)
      ORDER BY p.age ASC NULLS LAST, p.name, p.person
      LIMIT $8 OFFSET $9
    `, [team.cnes, team.ine, sex, minAge ?? null, maxAge ?? null, area ?? null, term, pageSize + 1, offset]);
  } else {
    rows = await queryPEC<QualityRow>(`
      WITH ${qualitySource}
      SELECT p.name, p.area, p.sex, p.age, p.birth_date AS "birthDate",
        p.active IS TRUE AS active, p.deceased,
        p.cpf IS NOT NULL AS "hasCpf", p.cns IS NOT NULL AS "hasCns",
        CASE WHEN p.deceased THEN p.death_date::text END AS "deathDate",
        d.kind AS "documentKind", d.group_number AS "duplicateGroup", d.members AS "groupSize"
      FROM people p
      LEFT JOIN duplicate_documents d ON $3='duplicates'
        AND ((d.kind='CPF' AND d.value=p.cpf) OR (d.kind='CNS' AND d.value=p.cns))
      WHERE ($3='duplicates' AND p.active AND d.kind IS NOT NULL)
         OR ($3='missing-cpf' AND p.active AND p.cpf IS NULL)
         OR ($3='deaths' AND p.deceased)
         OR ($3='search' AND (p.active OR p.deceased) AND (
             ($5::text IS NOT NULL AND ((length($5)=11 AND p.cpf=$5) OR (length($5)=15 AND p.cns=$5)))
             OR ($5 IS NULL AND (
               strpos(${normalized("p.name")}, ${normalized("$4::text")})>0 OR
               strpos(${normalized("p.civil_name")}, ${normalized("$4::text")})>0
             ))
           ))
      ORDER BY d.kind, d.group_number,
        CASE WHEN $3='deaths' THEN p.death_date END DESC NULLS LAST, p.name, p.person
      LIMIT $6 OFFSET $7
    `, [team.cnes, team.ine, kind, term, document, pageSize + 1, offset]);
  }

  return { rows: rows.slice(0, pageSize), page, hasNextPage: page < 500 && rows.length > pageSize };
}
