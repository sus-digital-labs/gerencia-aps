import { TRPCError } from "@trpc/server";
import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "./pec-db";

export type AgendaPerson = { id: string; name: string };
type ScopedRow = { active_scope: boolean };
type PecVisitDay = { date: string; worker: AgendaPerson; visits: number };

const scope = `selected_scope AS (
  SELECT e.co_seq_equipe AS team,u.co_seq_unidade_saude AS unit
  FROM tb_equipe e JOIN tb_unidade_saude u ON u.co_seq_unidade_saude=e.co_unidade_saude
  WHERE u.nu_cnes=$1 AND e.nu_ine=$2 AND u.st_ativo=1 AND e.st_ativo=1
), gate AS (SELECT count(*)=1 AS active_scope FROM selected_scope)`;

const workers = `workers AS (
  SELECT DISTINCT p.co_seq_prof AS id,COALESCE(NULLIF(btrim(p.no_social_profissional),''),
    NULLIF(btrim(p.no_civil_profissional),'')) AS name
  FROM selected_scope s
  JOIN tb_lotacao l ON l.co_equipe=s.team AND l.co_unidade_saude=s.unit AND l.dt_desativacao_lotacao IS NULL
  JOIN tb_ator_papel a ON a.co_seq_ator_papel=l.co_ator_papel AND a.co_prof=l.co_prof AND a.st_ativo=1
  JOIN tb_cbo cbo ON cbo.co_cbo=l.co_cbo AND cbo.co_cbo_2002='515105'
  JOIN tb_prof p ON p.co_seq_prof=l.co_prof
  WHERE (SELECT active_scope FROM gate)
    AND COALESCE(NULLIF(btrim(p.no_social_profissional),''),NULLIF(btrim(p.no_civil_profissional),'')) IS NOT NULL
)`;

const residents = (condition: string) => `residents AS (
  SELECT c.co_seq_cidadao AS id,COALESCE(NULLIF(btrim(c.no_social),''),NULLIF(btrim(c.no_cidadao),'')) AS name
  FROM tb_cidadao_vinculacao_equipe v JOIN tb_cidadao c ON c.co_seq_cidadao=v.co_cidadao
  WHERE (SELECT active_scope FROM gate) AND v.nu_cnes=$1 AND v.nu_ine=$2
    AND v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0
    AND c.st_ativo=1 AND c.st_ativo_para_exibicao=1 AND c.st_faleceu=0 AND c.dt_obito IS NULL
    AND c.st_fora_area=0 AND (${condition})
    AND COALESCE(NULLIF(btrim(c.no_social),''),NULLIF(btrim(c.no_cidadao),'')) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM tb_cidadao_nucleo_familiar n
      JOIN tb_familia f ON f.co_seq_familia=n.co_familia AND f.nu_cnes=$1 AND f.nu_ine=$2
        AND f.st_familia_ainda_reside=1 AND f.st_domicilio_ativo=1
      JOIN tb_cds_domicilio d ON d.co_seq_cds_domicilio=f.co_cds_domicilio AND d.nu_cnes=$1 AND d.nu_ine=$2
        AND d.st_ativo=1 AND d.st_fora_area=0
      WHERE n.co_cidadao=c.co_seq_cidadao AND n.nu_cnes=$1 AND n.nu_ine=$2 AND n.st_mudou_se=0
    )
)`;

function requireActiveScope<T extends ScopedRow>(row: T | undefined): T {
  if (!row?.active_scope) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "O PEC não confirmou o par ativo de unidade e equipe." });
  }
  return row;
}

export async function checkPecAgendaScope(input: PecTeamScope) {
  const [row] = await queryPEC<ScopedRow>(`WITH ${scope} SELECT active_scope FROM gate`, [input.cnes, input.ine]);
  requireActiveScope(row);
}

export async function listPecAgendaWorkers(input: PecTeamScope) {
  const [row] = await queryPEC<ScopedRow & { rows: AgendaPerson[] }>(`WITH ${scope}, ${workers}
    SELECT gate.active_scope,coalesce((
      SELECT json_agg(json_build_object('id',id::text,'name',name) ORDER BY lower(name),id) FROM workers
    ),'[]'::json) AS rows FROM gate`, [input.cnes, input.ine]);
  return { rows: requireActiveScope(row).rows };
}

const pageSize = 25;
export async function listPecAgendaPeople(input: PecTeamScope & { query: string; page: number }) {
  const { cnes, ine, query, page } = input;
  if (query.length < 2) {
    await checkPecAgendaScope(input);
    return { rows: [], page, hasNextPage: false };
  }
  const [row] = await queryPEC<ScopedRow & { rows: AgendaPerson[] }>(`WITH ${scope}, ${residents(
    "strpos(lower(COALESCE(NULLIF(btrim(c.no_social),''),NULLIF(btrim(c.no_cidadao),''))), lower($3))>0",
  )}, page AS (
    SELECT * FROM residents ORDER BY lower(name),id LIMIT $4 OFFSET $5
  )
  SELECT gate.active_scope,coalesce((
    SELECT json_agg(json_build_object('id',id::text,'name',name) ORDER BY lower(name),id) FROM page
  ),'[]'::json) AS rows FROM gate`, [cnes, ine, query, pageSize + 1, (page - 1) * pageSize]);
  const { rows } = requireActiveScope(row);
  return { rows: rows.slice(0, pageSize), page, hasNextPage: rows.length > pageSize };
}

export async function assertBookablePecPeople(input: PecTeamScope & { workerId: string; recipientId: string }) {
  const [row] = await queryPEC<ScopedRow & { worker: boolean; resident: boolean }>(`WITH
    ${scope}, ${workers}, ${residents("c.co_seq_cidadao=$4::bigint")}
    SELECT gate.active_scope,EXISTS (SELECT 1 FROM workers WHERE id=$3::bigint) AS worker,
      EXISTS (SELECT 1 FROM residents) AS resident FROM gate`, [input.cnes, input.ine, input.workerId, input.recipientId]);
  const eligible = requireActiveScope(row);
  if (!eligible.worker || !eligible.resident) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Confira o ACS ativo e o morador atualmente vinculado à unidade e equipe." });
  }
}

export async function loadPecAgendaDirectory(
  input: PecTeamScope, range: { start: string; end: string }, residentIds: string[],
) {
  const [row] = await queryPEC<ScopedRow & {
    workers: AgendaPerson[];
    residents: AgendaPerson[];
    visits: PecVisitDay[];
  }>(`WITH ${scope}, ${workers}, ${residents("c.co_seq_cidadao=ANY($5::bigint[])")}, visits AS (
    SELECT to_char(v.dt_visita_marcada,'YYYY-MM-DD') AS date,w.id,w.name,count(*)::int AS visits
    FROM tb_agendamento_visita_imovel v
    JOIN tb_cds_domicilio d ON d.co_seq_cds_domicilio=v.co_domicilio AND d.nu_cnes=$1 AND d.nu_ine=$2
      AND d.st_ativo=1 AND d.st_fora_area=0
    JOIN workers w ON w.id=v.co_profissional
    WHERE v.dt_visita_marcada >= $3::date AND v.dt_visita_marcada < $4::date
    GROUP BY v.dt_visita_marcada,w.id,w.name
  )
  SELECT gate.active_scope,
    coalesce((SELECT json_agg(json_build_object('id',id::text,'name',name)) FROM workers),'[]'::json) AS workers,
    coalesce((SELECT json_agg(json_build_object('id',id::text,'name',name)) FROM residents),'[]'::json) AS residents,
    coalesce((SELECT json_agg(json_build_object('date',date,'worker',json_build_object('id',id::text,'name',name),
      'visits',visits) ORDER BY date,lower(name),id) FROM visits),'[]'::json) AS visits
  FROM gate`, [input.cnes, input.ine, range.start, range.end, residentIds]);
  return requireActiveScope(row);
}
