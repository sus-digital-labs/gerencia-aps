import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";

const pgUrl = process.env.SUS_TEST_PG96_URL;
const { poolRef } = vi.hoisted(() => ({ poolRef: { pool: undefined as pg.Pool | undefined } }));

vi.mock("../pec-db", () => ({
  queryPEC: async <Row extends pg.QueryResultRow>(sql: string, values: unknown[] = []): Promise<Row[]> => {
    if (!poolRef.pool) throw new Error("PG 9.6 test pool not initialized");
    const client = await poolRef.pool.connect();
    try {
      await client.query("BEGIN READ ONLY");
      const res = await client.query<Row>(sql, values);
      await client.query("COMMIT");
      return res.rows;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  },
}));

import { loadPecChronicCare, loadChronicContributions } from "./pec-chronic-care";
import { loadPecMaternalCare, loadMaternalContributions } from "./pec-maternal-care";
import { loadPecPreventiveCare, loadPreventiveContributions } from "./pec-preventive-care";
import { baseSeeds, dayKey, makeCpf, makeCns, schemaSql } from "./pec-pg96-fixtures";

describe.skipIf(!pgUrl)("PostgreSQL 9.6.24 M1 real SQL edge-case & reconciliation suite", () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = new pg.Pool({
      connectionString: pgUrl,
      max: 2,
      options: "-c search_path=m1_pg96,public",
    });
    poolRef.pool = pool;
    await pool.query("SELECT 1");
  });

  afterAll(async () => {
    poolRef.pool = undefined;
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query(schemaSql);
    await pool.query(baseSeeds);
  });

  it("F4 & F6 & F10b: C4 CBO 2234 (>= 2026-07), C6 doses 1/2/8/9 + transcrição, e reconciliação/412", async () => {
    const cpfDiab = makeCpf(100000001);
    const cpfSenior1 = makeCpf(100000002);
    const cpfSenior2 = makeCpf(100000003);
    const cpfSeniorInvalidDose = makeCpf(100000004);
    const cpfForaArea = makeCpf(100000005);

    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (1, 'Diabetico Farmacia', NULL, NULL, '1970-01-01', '01'),
        (2, 'Idoso Dose 2', NULL, NULL, '1955-01-01', '01'),
        (3, 'Idoso Transcricao', NULL, NULL, '1954-01-01', '01'),
        (4, 'Idoso Dose 10 Invalida', NULL, NULL, '1953-01-01', '01'),
        (5, 'Fora Area', NULL, NULL, '1952-01-01', 'FA');

      INSERT INTO ta_cidadao VALUES
        (1, 1, 'I', '2024-01-01', 1, 0, 0, NULL, '1970-01-01', '${cpfDiab}', NULL, 'Diabetico Farmacia', 'MASCULINO', NULL, 0),
        (2, 2, 'I', '2024-01-01', 1, 0, 0, NULL, '1955-01-01', '${cpfSenior1}', NULL, 'Idoso Dose 2', 'MASCULINO', NULL, 0),
        (3, 3, 'I', '2024-01-01', 1, 0, 0, NULL, '1954-01-01', '${cpfSenior2}', NULL, 'Idoso Transcricao', 'FEMININO', NULL, 0),
        (4, 4, 'I', '2024-01-01', 1, 0, 0, NULL, '1953-01-01', '${cpfSeniorInvalidDose}', NULL, 'Idoso Dose 10 Invalida', 'FEMININO', NULL, 0),
        (5, 5, 'I', '2024-01-01', 1, 1, 0, NULL, '1952-01-01', '${cpfForaArea}', NULL, 'Fora Area', 'MASCULINO', NULL, 0);

      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (1, 1, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-1', '2026-01-01'),
        (2, 2, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-2', '2026-01-01'),
        (3, 3, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-3', '2026-01-01'),
        (4, 4, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-4', '2026-01-01'),
        (5, 5, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-5', '2026-01-01');

      -- Cidadao 1 possui DOIS tb_fat_cidadao_pec ativos (multiplos registros no mesmo co_cidadao)
      INSERT INTO tb_fat_cidadao_pec VALUES
        (1, 1, '${cpfDiab}', NULL, 0, ${dayKey("1970-01-01")}),
        (11, 1, '${cpfDiab}', NULL, 0, ${dayKey("1970-01-01")}),
        (2, 2, '${cpfSenior1}', NULL, 0, ${dayKey("1955-01-01")}),
        (3, 3, '${cpfSenior2}', NULL, 0, ${dayKey("1954-01-01")}),
        (4, 4, '${cpfSeniorInvalidDose}', NULL, 0, ${dayKey("1953-01-01")}),
        (5, 5, '${cpfForaArea}', NULL, 0, ${dayKey("1952-01-01")});

      INSERT INTO tb_prontuario VALUES (1, 1);
      INSERT INTO tb_atend VALUES (1, 1, 4);
      INSERT INTO tb_atend_prof VALUES (1, 1, '2025-01-10 09:00', 0);
      INSERT INTO ta_problema VALUES (1, 1, 'I', '2025-01-10', 'prob-diab-1', 1, 1, 'up-1', 1, 1);
      INSERT INTO ta_problema_evolucao VALUES (1, 1, 'I', '2025-01-10', 0, 1, 'up-1', 0, '2025-01-10', NULL);

      -- Historico 12m + fechamento 2026-08 (com ultimo procedimento em 2026-08-28, nao no dia 31)
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento
      ) VALUES
        (1, 1, 20250110, 4, 1, 1, 1, 1, 1, '1970-01-01', '${cpfDiab}', 'f-diab-diag', 1),
        (2, 2, 20260831, 4, 1, 1, 1, 1, 1, '1955-01-01', '${cpfSenior1}', 'f-sen-cut', 1);
      INSERT INTO tb_fat_atd_ind_problemas VALUES (1, 1, 20250110, 'prob-diab-1', 1, 1, 1);

      -- HbA1c por Farmaceutico (CBO 223415 = id 4) em 2026-05 (conta em 2026-08, NAO conta em 2026-06)
      INSERT INTO tb_fat_proced_atend_proced VALUES
        (11, 20260515, 7, 1, 1, 4, 1, 1, '1970-01-01', 'f-hba1c-farm', 1),
        (1, 20260828, 7, 1, 1, 4, 1, 2, '1970-01-01', 'f-pes-farm', 1);

      -- Visitas: 2 visitas com 29 dias (falha) para idoso 4, e 30 dias (passa) para idoso 2
      INSERT INTO tb_fat_visita_domiciliar (
        co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_unidade_saude, co_dim_cbo, co_dim_profissional,
        co_dim_desfecho_visita, dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, st_mot_vis_acompanhamento
      ) VALUES
        (2, 20260701, 8, 1, 3, 1, 1, '1955-01-01', '${cpfSenior1}', 'v-1', 1),
        (2, 20260731, 8, 1, 3, 1, 2, '1955-01-01', '${cpfSenior1}', 'v-2', 1),
        (4, 20260702, 8, 1, 3, 1, 1, '1953-01-01', '${cpfSeniorInvalidDose}', 'v-3', 1),
        (4, 20260731, 8, 1, 3, 1, 1, '1953-01-01', '${cpfSeniorInvalidDose}', 'v-4', 1),
        (2, 20260830, 8, 1, 3, 1, 1, '1955-01-01', '${cpfSenior1}', 'v-5', 1);

      -- Vacinas Influenza C6:
      -- Idoso 2: dose '2' com MIV completo (passa)
      -- Idoso 3: transcricao st_registro_anterior=1, dose '8', estrategia/lote/fab NULL (passa)
      -- Idoso 4: dose '10' (nao aceita em 1,2,8,9 -> falha)
      INSERT INTO tb_fat_vacinacao VALUES
        (1, 2, 20260820, 9, 1, 1, '1955-01-01', '${cpfSenior1}', NULL, 'vac-1', 1),
        (2, 3, 20260821, 9, 1, 1, '1954-01-01', '${cpfSenior2}', NULL, 'vac-2', 1),
        (3, 4, 20260822, 9, 1, 1, '1953-01-01', '${cpfSeniorInvalidDose}', NULL, 'vac-3', 1);
      INSERT INTO tb_fat_vacinacao_vacina VALUES
        (1, 20260820, 1, 1, 1, 2, 1, 1, 'vac-1', 1, 'LOTE1', 0, 0),
        (2, 20260821, 1, 1, 2, 8, NULL, NULL, 'vac-2', 1, NULL, 1, 0),
        (3, 20260822, 1, 1, 1, 10, 1, 1, 'vac-3', 1, 'LOTE2', 0, 0);
    `);

    const scope = { cnes: "2402750", ine: "0000181498" };
    const card = await loadPecChronicCare(scope, "2026-06", "2026-08", "2026-09");
    const c4Jun = card.byMonth.get("2026-06")?.C4;
    const c4Aug = card.byMonth.get("2026-08")?.C4;
    const c6Aug = card.byMonth.get("2026-08")?.C6;

    // 2026-06 (< 2026-07): CBO 223415 nao pontua HbA1c; em 2026-08 (>= 2026-07): pontua!
    expect(c4Jun?.status).toBe("READY");
    expect(c4Jun?.criteria.find(c => c.id === "hemoglobin")?.observedPeople).toBe(0);
    expect(c4Aug?.status).toBe("READY");
    expect(c4Aug?.criteria.find(c => c.id === "hemoglobin")?.observedPeople).toBe(1);
    expect(c4Aug?.criteria.find(c => c.id === "feet")?.observedPeople).toBe(1);

    // C6: 3 idosos elegiveis (Fora Area excluido), 2 vacinados (dose 2 + transcricao st_registro_anterior=1), 1 com visitas >= 30d
    expect(c6Aug?.status).toBe("READY");
    if (c6Aug?.status === "READY") {
      expect(c6Aug.evidence?.observedEligiblePeople).toBe(3);
      expect(c6Aug.criteria.find(c => c.id === "influenza")?.observedPeople).toBe(2);
      expect(c6Aug.criteria.find(c => c.id === "visits")?.observedPeople).toBe(1);
    }

    // Reconciliacao Card x Lista Nominal
    const c4List = await loadChronicContributions({ ...scope, code: "C4", month: "2026-08", page: 1, pageSize: 50, currentMonth: "2026-09" });
    expect(c4List.total).toBe(1);
    expect(c4List.teamType).toBe("70");
    expect(c4List.eapAutoCredit).toBe(false);
    expect(c4List.rows[0]?.numerator).toBe(c4Aug?.status === "READY" ? c4Aug.value : -1);

    const c6List = await loadChronicContributions({ ...scope, code: "C6", month: "2026-08", page: 1, pageSize: 50, currentMonth: "2026-09" });
    expect(c6List.total).toBe(3);
    const sumPointsC6 = c6List.rows.reduce((s, r) => s + r.numerator, 0);
    expect(c6Aug?.status === "READY" ? c6Aug.numerator : -1).toBe(sumPointsC6);

    // Se vacina parar em 2026-07-31, C6 nominal deve retornar 412 PRECONDITION_FAILED igual ao Card!
    await pool.query("SET search_path TO m1_pg96, public; DELETE FROM tb_fat_vacinacao_vacina; DELETE FROM tb_fat_vacinacao;");
    await expect(loadChronicContributions({ ...scope, code: "C6", month: "2026-08", page: 1, pageSize: 50, currentMonth: "2026-09" }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("F5 & F7 & F9 & F10b: C2/C3 antropometria 3224, mesmo dia, dum IS NULL com IG, ciclos sucessivos, eAP 76 e 412", async () => {
    const cpfChild = makeCpf(200000001);
    const cpfGest1 = makeCpf(200000002);
    const cpfGest2 = makeCpf(200000003);
    const cpfDupA = makeCpf(200000004);
    const cpfDupB = cpfDupA; // Duplicado entre co_cidadao distintos -> excludedRecords

    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (10, 'Crianca Mesmo Dia', NULL, NULL, '2025-10-10', '01'),
        (11, 'Gestante IG Null DUM', NULL, NULL, '1995-05-05', '01'),
        (12, 'Gestante Ciclos Sucessivos', NULL, NULL, '1993-03-03', '01'),
        (13, 'Duplicada A', NULL, NULL, '2025-11-01', '01'),
        (14, 'Duplicada B', NULL, NULL, '2025-11-02', '01');

      INSERT INTO ta_cidadao VALUES
        (10, 10, 'I', '2025-10-15', 1, 0, 0, NULL, '2025-10-10', '${cpfChild}', NULL, 'Crianca Mesmo Dia', 'FEMININO', NULL, 0),
        (11, 11, 'I', '2025-01-01', 1, 0, 0, NULL, '1995-05-05', '${cpfGest1}', NULL, 'Gestante IG Null DUM', 'FEMININO', NULL, 0),
        (12, 12, 'I', '2024-01-01', 1, 0, 0, NULL, '1993-03-03', '${cpfGest2}', NULL, 'Gestante Ciclos Sucessivos', 'FEMININO', NULL, 0),
        (13, 13, 'I', '2025-11-05', 1, 0, 0, NULL, '2025-11-01', '${cpfDupA}', NULL, 'Duplicada A', 'FEMININO', NULL, 0),
        (14, 14, 'I', '2025-11-05', 1, 0, 0, NULL, '2025-11-02', '${cpfDupB}', NULL, 'Duplicada B', 'FEMININO', NULL, 0);

      -- Vinculadas na equipe eAP 76 (0000181499) sem tb_fat_visita_domiciliar!
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (10, 10, 'I', '2025-10-15', '2402750', '0000181499', 1, 0, 0, 'c-10', '2026-01-01'),
        (11, 11, 'I', '2025-01-01', '2402750', '0000181499', 1, 0, 0, 'c-11', '2026-01-01'),
        (12, 12, 'I', '2024-01-01', '2402750', '0000181499', 1, 0, 0, 'c-12', '2026-01-01'),
        (13, 13, 'I', '2025-11-05', '2402750', '0000181499', 1, 0, 0, 'c-13', '2026-01-01'),
        (14, 14, 'I', '2025-11-05', '2402750', '0000181499', 1, 0, 0, 'c-14', '2026-01-01');

      INSERT INTO tb_fat_cidadao_pec VALUES
        (10, 10, '${cpfChild}', NULL, 0, ${dayKey("2025-10-10")}),
        (11, 11, '${cpfGest1}', NULL, 0, ${dayKey("1995-05-05")}),
        (12, 12, '${cpfGest2}', NULL, 0, ${dayKey("1993-03-03")}),
        (13, 13, '${cpfDupA}', NULL, 0, ${dayKey("2025-11-01")}),
        (14, 14, '${cpfDupB}', NULL, 0, ${dayKey("2025-11-02")});

      -- Cobertura historica de atendimentos + vacinas (sem tb_fat_visita_domiciliar e sem tb_fat_atividade_coletiva/odonto)
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1, co_dim_tp_particip_cidadao,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, nu_peso, nu_altura, nu_pressao_sistolica, nu_pressao_diastolica,
        ds_filtro_ciaps, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        -- Ancora historica anterior a birth 2025-10-10 e corte 2026-08-31
        (100, 10, 20240101, 4, 1, 1, 1, 1, 2, 1, '2025-10-10', '${cpfChild}', 'f-hist', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
        -- Crianca 10: 9 datas peso+altura? Aqui 1 data por TSB 322405 (NAO deve contar!) + 9 datas peso no MIAI (2235) + altura no MIP (2235) no MESMO dia!
        (101, 10, 20251020, 4, 1, 5, 1, 1, 2, 2, '2025-10-10', '${cpfChild}', 'f-tsb', 1, 3.5, 50.0, NULL, NULL, NULL, NULL, NULL),
        -- Gestante 11 (dum IS NULL): tem consulta pre-natal em 2026-03-01 com IG 10 semanas -> DUM estimada = 2025-12-21!
        (102, 11, 20260301, 4, 1, 1, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-1', 1, 65.0, 165.0, 110, 70, 'W78', NULL, 10),
        -- Gestante 11: TSB (322405) mede PA (deve contar em C3-C!) + peso/altura (NAO conta em C3-D!) em 7 datas -> so PA conta!
        (103, 11, 20260401, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa1', 1, 66.0, 165.0, 110, 70, NULL, NULL, NULL),
        (104, 11, 20260415, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa2', 1, 66.5, 165.0, 110, 70, NULL, NULL, NULL),
        (105, 11, 20260501, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa3', 1, NULL, NULL, 110, 70, NULL, NULL, NULL),
        (106, 11, 20260515, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa4', 1, NULL, NULL, 110, 70, NULL, NULL, NULL),
        (107, 11, 20260601, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa5', 1, NULL, NULL, 110, 70, NULL, NULL, NULL),
        (108, 11, 20260615, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa6', 1, NULL, NULL, 110, 70, NULL, NULL, NULL),
        (109, 11, 20260831, 4, 1, 5, 1, 1, 2, 1, '1995-05-05', '${cpfGest1}', 'f-g11-pa7', 1, NULL, NULL, 110, 70, NULL, NULL, NULL);

      -- 9 dias distintos para Crianca 10: peso no MIAI, altura no MIP no mesmo dia!
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1, co_dim_tp_particip_cidadao,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, nu_peso, ds_filtro_ciaps
      )
      SELECT 200 + i, 10, to_char(('2025-11-01'::date + (i * 20)), 'YYYYMMDD')::bigint,
        4, 1, 1, 1, 1, 2, 2, '2025-10-10', '${cpfChild}', 'f-c10-' || i, 1, 4.0 + i, 'ABP004'
      FROM generate_series(0, 8) i;

      INSERT INTO tb_fat_proced_atend (
        co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_unidade_saude, co_dim_cbo, co_dim_profissional,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, nu_altura
      )
      SELECT 10, to_char(('2025-11-01'::date + (i * 20)), 'YYYYMMDD')::bigint,
        7, 1, 1, 1, '2025-10-10', '${cpfChild}', 'p-c10-' || i, 1, 52.0 + i
      FROM generate_series(0, 8) i;

      INSERT INTO tb_fat_vacinacao VALUES (10, 10, 20260831, 9, 1, 1, '2025-10-10', '${cpfChild}', NULL, 'v-c10', 1);

      -- Prontuarios e pre-natal para Gestantes 11 (dum IS NULL) e 12 (dois ciclos sucessivos sem dt_desfecho)
      INSERT INTO tb_prontuario VALUES (11, 11), (12, 12);
      INSERT INTO ta_problema VALUES
        (11, 11, 'I', '2026-03-01', 'p-g11', 11, 11, 'up-g11', 3, 3),
        (12, 12, 'I', '2025-09-01', 'p-g12-1', 12, 12, 'up-g12-1', 3, 3),
        (13, 13, 'I', '2026-07-01', 'p-g12-2', 13, 12, 'up-g12-2', 3, 3);
      INSERT INTO ta_pre_natal VALUES
        (11, 11, 'I', '2026-03-01', 11, 11, NULL, NULL, 'pn-11', NULL),
        (12, 12, 'I', '2025-09-05', 12, 12, '2025-09-01', NULL, 'pn-12-1', 'DUM'),
        (13, 13, 'I', '2026-07-05', 13, 12, '2026-07-01', NULL, 'pn-12-2', 'DUM');
    `);

    const scopeEap = { cnes: "2402750", ine: "0000181499" };
    const card = await loadPecMaternalCare(scopeEap, "2026-08", "2026-08", "2026-09");
    const c2 = card.byMonth.get("2026-08")?.C2;
    const c3 = card.byMonth.get("2026-08")?.C3;

    // C2: Crianca 10 elegivel; Duplicadas 13 e 14 excluidas e contadas em excludedRecords = 2;
    // eAP 76 auto-credita D sem inventar visitas; mesmo dia MIAI+MIP conta 9 datas em C; TSB 3224 nao conta!
    expect(c2?.status).toBe("READY");
    if (c2?.status === "READY") {
      expect(c2.denominator).toBe(1);
      expect(c2.excludedRecords).toBe(2);
      expect(c2.criteria.find(c => c.id === "B")?.observedOngoing).toBe(1);
      expect(c2.criteria.find(c => c.id === "C")?.observedOngoing).toBe(1);
      expect(c2.criteria.find(c => c.id === "D")?.observedOngoing).toBe(1);
    }

    // C3: Gestante 11 (dum IS NULL -> IG 10s) + Gestante 12 (2 ciclos sucessivos sem dt_desfecho = 2 episodios, 1 completed + 1 ongoing)
    expect(c3?.status).toBe("READY");
    if (c3?.status === "READY") {
      expect(c3.denominator).toBe(3);
      expect(c3.excludedRecords).toBe(0);
      expect(c3.evidence?.observedCompleted).toBe(1); // ciclo 1 da gestante 12 (gestation_end = 2026-06-22, +42 = 2026-08-03 <= 2026-08-31)
      expect(c3.evidence?.observedOngoing).toBe(2);   // gestante 11 + ciclo 2 da gestante 12
      // Gestante 11 teve 7 PAs por TSB 322405 (C=1) e apenas 1 peso/altura valido (D=0, pois 6 foram com 322405!)
      expect(c3.criteria.find(c => c.id === "C")?.observedOngoing).toBe(1);
      expect(c3.criteria.find(c => c.id === "D")?.observedOngoing).toBe(0);
    }

    // Lista nominal C2 & C3: eapAutoCredit propagado e reconciliado
    const c2List = await loadMaternalContributions({ ...scopeEap, code: "C2", month: "2026-08", currentMonth: "2026-09", page: 1, pageSize: 50 });
    expect(c2List.total).toBe(1);
    expect(c2List.teamType).toBe("76");
    expect(c2List.eapAutoCredit).toBe(true);
    expect(c2List.rows[0]?.practices.find(p => p.id === "D")?.eapAutoCredit).toBe(true);
    expect(c2List.rows[0]?.practices.find(p => p.id === "C")?.eapAutoCredit).toBeUndefined();

    const c3List = await loadMaternalContributions({ ...scopeEap, code: "C3", month: "2026-08", currentMonth: "2026-09", page: 1, pageSize: 50 });
    expect(c3List.total).toBe(3);
    expect(c3List.eapAutoCredit).toBe(true);
    expect(c3List.rows[0]?.practices).toHaveLength(11); // A..K sem L
    expect(c3List.rows[0]?.practices.find(p => p.id === "E")?.eapAutoCredit).toBe(true);
    expect(c3List.rows[0]?.practices.find(p => p.id === "J")?.eapAutoCredit).toBe(true);

    // Se eSF 70 nao tiver tb_fat_visita_domiciliar, nominal C2 rejeita com 412 PRECONDITION_FAILED
    await pool.query("SET search_path TO m1_pg96, public; UPDATE ta_cidadao_vinculacao_equipe SET nu_ine = '0000181498';");
    await expect(loadMaternalContributions({ cnes: "2402750", ine: "0000181498", code: "C2", month: "2026-08", currentMonth: "2026-09", page: 1, pageSize: 50 }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("F7 C3 Prática E sem 30d e desfechos 1/2/3 vs C2-D apenas desfecho 1", async () => {
    const cpfGest = makeCpf(300000001);
    const cpfChild = makeCpf(300000002);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (20, 'Gestante Visitas Rapidas', NULL, NULL, '1994-01-01', '01'),
        (21, 'Crianca Desfecho 2', NULL, NULL, '2026-02-01', '01');
      INSERT INTO ta_cidadao VALUES
        (20, 20, 'I', '2025-01-01', 1, 0, 0, NULL, '1994-01-01', '${cpfGest}', NULL, 'Gestante Visitas Rapidas', 'FEMININO', NULL, 0),
        (21, 21, 'I', '2026-02-05', 1, 0, 0, NULL, '2026-02-01', '${cpfChild}', NULL, 'Crianca Desfecho 2', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (20, 20, 'I', '2025-01-01', '2402750', '0000181498', 1, 0, 0, 'c-20', '2026-03-01'),
        (21, 21, 'I', '2026-02-05', '2402750', '0000181498', 1, 0, 0, 'c-21', '2026-03-01');
      INSERT INTO tb_fat_cidadao_pec VALUES
        (20, 20, '${cpfGest}', NULL, 0, ${dayKey("1994-01-01")}),
        (21, 21, '${cpfChild}', NULL, 0, ${dayKey("2026-02-01")});

      INSERT INTO tb_prontuario VALUES (20, 20);
      INSERT INTO ta_problema VALUES (20, 20, 'I', '2026-03-01', 'p-20', 20, 20, 'up-20', 3, 3);
      INSERT INTO ta_pre_natal VALUES (20, 20, 'I', '2026-03-01', 20, 20, '2026-02-01', NULL, 'pn-20', 'DUM');

      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1, co_dim_tp_particip_cidadao,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, ds_filtro_ciaps
      ) VALUES
        (300, 20, 20240101, 4, 1, 1, 1, 1, 1, 2, '1994-01-01', '${cpfGest}', 'f-hist', 1, NULL),
        (301, 20, 20260301, 4, 1, 1, 1, 1, 1, 2, '1994-01-01', '${cpfGest}', 'f-pn1', 1, 'W78'),
        (302, 20, 20260831, 4, 1, 1, 1, 1, 1, 2, '1994-01-01', '${cpfGest}', 'f-end', 1, NULL);

      INSERT INTO tb_fat_vacinacao VALUES (21, 21, 20260831, 9, 1, 1, '2026-02-01', '${cpfChild}', NULL, 'vac-21', 1);

      -- Gestante 20: 3 visitas em 5 dias (2026-03-02, 2026-03-04, 2026-03-06) com desfechos 1, 2 e 3 -> C3-E TRUE!
      -- Crianca 21: 1 visita com desfecho 1 ate 30d e 1 visita com desfecho 2 (recusada) -> C2-D FALSE!
      INSERT INTO tb_fat_visita_domiciliar (
        co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_unidade_saude, co_dim_cbo, co_dim_profissional,
        co_dim_desfecho_visita, dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, st_acomp_crianca, st_mot_vis_acompanhamento
      ) VALUES
        (20, 20260302, 8, 1, 3, 1, 1, '1994-01-01', '${cpfGest}', 'vg-1', 0, 1),
        (20, 20260304, 8, 1, 3, 1, 2, '1994-01-01', '${cpfGest}', 'vg-2', 0, 1),
        (20, 20260306, 8, 1, 3, 1, 3, '1994-01-01', '${cpfGest}', 'vg-3', 0, 1),
        (21, 20260210, 8, 1, 3, 1, 1, '2026-02-01', '${cpfChild}', 'vc-1', 1, 1),
        (21, 20260320, 8, 1, 3, 1, 2, '2026-02-01', '${cpfChild}', 'vc-2', 1, 1),
        (21, 20260825, 8, 1, 3, 1, 1, '2026-02-01', '${cpfChild}', 'vc-3', 1, 1);
    `);

    const scope = { cnes: "2402750", ine: "0000181498" };
    const card = await loadPecMaternalCare(scope, "2026-08", "2026-08", "2026-09");
    expect(card.byMonth.get("2026-08")?.C3.status).toBe("READY");
    expect(card.byMonth.get("2026-08")?.C3.criteria.find(c => c.id === "E")?.observedOngoing).toBe(1);
    expect(card.byMonth.get("2026-08")?.C2.status).toBe("READY");
    expect(card.byMonth.get("2026-08")?.C2.criteria.find(c => c.id === "D")?.observedOngoing).toBe(0);

    // Aborto com dt_desfecho = 2026-01-15 seguido por nova gestacao dum = 2026-02-10 (< 42d pos-desfecho):
    // nao deve fundir nem contaminar a segunda gestacao com excluded_condition!
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO ta_problema VALUES
        (22, 22, 'I', '2025-11-01', 'p-aborto', 22, 20, 'up-ab', 4, 4),
        (23, 23, 'I', '2026-03-01', 'p-nova', 23, 20, 'up-nv', 3, 3);
      DELETE FROM ta_pre_natal WHERE co_seq_pre_natal = 20;
      INSERT INTO ta_pre_natal VALUES
        (21, 21, 'I', '2025-11-01', 22, 20, '2025-10-15', '2026-01-15', 'pn-ab', 'DUM'),
        (22, 22, 'I', '2026-03-01', 23, 20, '2026-02-10', NULL, 'pn-nv', 'DUM');
    `);
    const afterAbortion = await loadPecMaternalCare(scope, "2026-08", "2026-08", "2026-09");
    const c3After = afterAbortion.byMonth.get("2026-08")?.C3;
    expect(c3After?.status).toBe("READY");
    if (c3After?.status === "READY") {
      expect(c3After.denominator).toBe(1);
      expect(c3After.excludedRecords).toBe(0);
    }
  });

  it("F8 & F10b: C7 0201020084, 0301010250 fallback, 0202100251 60m >= 2026-01, linkedPeople=0 e practiceSummary", async () => {
    const cpfMulherA = makeCpf(400000001);
    const cpfMulherC = makeCpf(400000002);
    const cpfMulherM = makeCpf(400000003);

    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (30, 'Mulher Autocoleta', NULL, NULL, '1990-01-01', '01'),
        (31, 'Mulher Teleconsulta', NULL, NULL, '2000-01-01', '01'),
        (32, 'Mulher HPV Molecular', NULL, NULL, '1988-01-01', '01');

      -- Sem nenhuma menina 9-14 anos -> coorte B (HPV vacina) = 0 vinculadas!
      INSERT INTO ta_cidadao VALUES
        (30, 30, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-01-01', '${cpfMulherA}', NULL, 'Mulher Autocoleta', 'FEMININO', NULL, 0),
        (31, 31, 'I', '2024-01-01', 1, 0, 0, NULL, '2000-01-01', '${cpfMulherC}', NULL, 'Mulher Teleconsulta', 'FEMININO', NULL, 0),
        (32, 32, 'I', '2024-01-01', 1, 0, 0, NULL, '1988-01-01', '${cpfMulherM}', NULL, 'Mulher HPV Molecular', 'FEMININO', NULL, 0);

      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (30, 30, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-30', '2025-12-01'),
        (31, 31, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-31', '2025-12-01'),
        (32, 32, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-32', '2025-12-01');

      INSERT INTO tb_fat_cidadao_pec VALUES
        (30, 30, '${cpfMulherA}', NULL, 0, ${dayKey("1990-01-01")}),
        (31, 31, '${cpfMulherC}', NULL, 0, ${dayKey("2000-01-01")}),
        (32, 32, '${cpfMulherM}', NULL, 0, ${dayKey("1988-01-01")});

      INSERT INTO tb_fat_cad_individual VALUES
        ('cad-30', 30, 0, 20251201),
        ('cad-31', 31, 0, 20251201),
        ('cad-32', 32, 0, 20251201);

      -- Mulher 31: teleconsulta 0301010250 com participation = '1' e CIAP W10 -> conta em C7-C
      -- Corte em 2026-01-31
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1, co_dim_tp_particip_cidadao,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, ds_filtro_ciaps, ds_filtro_proced_avaliados
      ) VALUES
        (400, 31, 20251215, 4, 1, 1, 1, 1, 1, 1, '2000-01-01', '${cpfMulherC}', 'f-c7c', 1, 'W10', '0301010250'),
        (401, 30, 20260131, 4, 1, 1, 1, 1, 1, 1, '1990-01-01', '${cpfMulherA}', 'f-c7cut', 1, NULL, NULL);

      -- Mulher 30: autocoleta HPV 0201020084 no MIP por enfermeiro (223565) em 2025-11-10 -> qualified=true
      -- Mulher 32: HPV molecular 0202100251 avaliado em MIAI em 2021-10-01 (~51 meses atras: ignorado em 2025-12, valido em 2026-01!)
      INSERT INTO tb_fat_proced_atend_proced VALUES
        (30, 20251110, 7, 1, 1, 1, 1, 6, '1990-01-01', 'p-auto', 1),
        (32, 20260120, 7, 1, 1, 1, 1, 8, '1988-01-01', 'p-cut', 1);

      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1, co_dim_tp_particip_cidadao,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, ds_filtro_proced_avaliados
      ) VALUES
        (402, 32, 20211001, 4, 1, 1, 1, 1, 1, 1, '1988-01-01', '${cpfMulherM}', 'f-hpv50m', 1, '0202100251');

      -- Cobertura de vacina ate 2026-01-31 (sem meninas elegiveis em B)
      INSERT INTO tb_fat_vacinacao VALUES (30, 30, 20260131, 9, 1, 1, '1990-01-01', '${cpfMulherA}', NULL, 'v-cut', 1);
      INSERT INTO tb_fat_vacinacao_vacina VALUES (30, 20260130, 1, 1, 3, 9, 1, 1, 'v-cut', 1, 'L1', 0, 0);
    `);

    const scope = { cnes: "2402750", ine: "0000181498" };
    const card = await loadPecPreventiveCare(scope, "2025-12", "2026-01", "2026-02");
    const dez = card.byMonth.get("2025-12");
    const jan = card.byMonth.get("2026-01");

    // Em 2025-12: Mulher 30 (0201020084) conta em A (1/3); Mulher 32 (0202100251 50m) NAO conta em 2025-12;
    // Mulher 31 (0301010250 fallback) conta em C (1/3); coorte B = 0 vinculadas NAO derruba C7!
    expect(dez?.status).toBe("READY");
    if (dez?.status === "READY") {
      expect(dez.practices.A?.status).toBe("READY");
      expect(dez.practices.B?.status).toBe("NO_DATA");
      expect(dez.practices.C?.status).toBe("READY");
      // A: 1/3 * 20 = 6.6667; C: 1/3 * 30 = 10; B omitida -> denom = 50 -> value = 100 * (16.6667)/50 = 33.3333%
      expect(dez.denominator).toBe(50);
      expect(dez.value).toBeCloseTo(100 / 3, 4);
    }

    // Em 2026-01: 0202100251 (51 meses) passa a contar em A (2/3)!
    expect(jan?.status).toBe("READY");
    if (jan?.status === "READY") {
      if (jan.practices.A?.status === "READY") {
        expect(jan.practices.A.localEvidence?.peopleWithEvidence).toBe(2);
      }
      // A: 2/3 * 20 = 13.3333; C: 1/3 * 30 = 10; denom = 50 -> value = 46.6667%
      expect(jan.value).toBeCloseTo((40 / 3 + 10) * 2, 4);
    }

    // Lista nominal C7 retorna practiceSummary com pesos 20/30/30/20 reconciliado com o Card!
    const listJan = await loadPreventiveContributions({ ...scope, month: "2026-01", page: 1, pageSize: 50, currentMonth: "2026-02" });
    expect(listJan.total).toBe(3);
    expect(listJan.practiceSummary).toEqual({
      A: { weight: 20, eligible: 3, met: 2 },
      B: { weight: 30, eligible: 0, met: 0 },
      C: { weight: 30, eligible: 3, met: 1 },
      D: { weight: 20, eligible: 0, met: 0 },
    });

    // Sem vacinacao na fonte, C7 nominal geral deve rejeitar com 412 PRECONDITION_FAILED igual ao Card
    await pool.query("SET search_path TO m1_pg96, public; DELETE FROM tb_fat_vacinacao_vacina; DELETE FROM tb_fat_vacinacao;");
    await expect(loadPreventiveContributions({ ...scope, month: "2026-01", page: 1, pageSize: 50, currentMonth: "2026-02" }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});
