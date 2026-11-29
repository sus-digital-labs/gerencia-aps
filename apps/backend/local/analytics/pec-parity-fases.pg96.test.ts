import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { baseSeeds, dayKey, makeCpf, schemaSql } from "./pec-pg96-fixtures";
import { pregnancyCareNominalQuery } from "./pec-maternal-pregnancy";

const pgUrl = process.env.SUS_TEST_PG96_URL;
const scope = { cnes: "2402750", ine: "0000181498" };

describe.skipIf(!pgUrl)("Paridade Fases 2-6 · PG 9.6 (C3 trimestres, pós-óbito, qualidade e condições)", () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: pgUrl, max: 2, options: "-c search_path=m1_pg96,public" });
    await pool.query("SELECT 1");
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query("SET search_path TO m1_pg96, public");
    await pool.query(schemaSql);
    await pool.query(baseSeeds);
  });

  it("filtra C3 nominal por trimestre real sem fabricar DUM", async () => {
    const cpf1 = makeCpf(600000001);
    const cpf2 = makeCpf(600000002);
    // assessed_on para 2026-06 é 2026-06-30.
    // Gestante 60: DUM em 2026-05-01 => 60 dias => trimester_1
    // Gestante 61: DUM em 2026-01-10 => 171 dias => trimester_2
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (60, 'Gestante Trimestre Um', NULL, NULL, '1994-03-01', '01'),
        (61, 'Gestante Trimestre Dois', NULL, NULL, '1992-07-01', '01');
      INSERT INTO ta_cidadao VALUES
        (60, 60, 'I', '2024-01-01', 1, 0, 0, NULL, '1994-03-01', '${cpf1}', NULL, 'Gestante Trimestre Um', 'FEMININO', NULL, 0),
        (61, 61, 'I', '2024-01-01', 1, 0, 0, NULL, '1992-07-01', '${cpf2}', NULL, 'Gestante Trimestre Dois', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (60, 60, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-60', '2026-01-01'),
        (61, 61, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-61', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES
        (60, 60, '${cpf1}', NULL, 0, ${dayKey("1994-03-01")}),
        (61, 61, '${cpf2}', NULL, 0, ${dayKey("1992-07-01")});
      INSERT INTO tb_prontuario VALUES (60, 60), (61, 61);
      INSERT INTO ta_problema VALUES
        (60, 60, 'I', '2026-05-05', 'p-60', 60, 60, 'up-60', 3, 3),
        (61, 61, 'I', '2026-01-15', 'p-61', 61, 61, 'up-61', 3, 3);
      INSERT INTO ta_pre_natal VALUES
        (60, 60, 'I', '2026-05-05', 60, 60, NULL, NULL, 'pn-60', NULL),
        (61, 61, 'I', '2026-01-15', 61, 61, NULL, NULL, 'pn-61', NULL);
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (600, 60, 20260510, 4, 1, 1, 1, 1, 1, '1994-03-01', '${cpf1}', 'f-60', 1, 20260501, NULL),
        (601, 60, 20260630, 4, 1, 1, 1, 1, 1, '1994-03-01', '${cpf1}', 'f-60-b', 1, 20260501, NULL),
        (610, 61, 20260210, 4, 1, 1, 1, 1, 1, '1992-07-01', '${cpf2}', 'f-61', 1, 20260110, NULL),
        (611, 61, 20260630, 4, 1, 1, 1, 1, 1, '1992-07-01', '${cpf2}', 'f-61-b', 1, 20260110, NULL);
      INSERT INTO tb_fat_atd_ind_problemas VALUES
        (600, 60, 20260510, 'f-60', 1, NULL, 3),
        (610, 61, 20260210, 'f-61', 1, NULL, 3);
    `);

    const all = await pool.query<{ name: string | null; trimester_stage: string | null }>(pregnancyCareNominalQuery, [
      scope.cnes, scope.ine, "2026-06-01", "2026-06-01", 50, 0, null, null, null, null, null,
    ]);
    const byName = new Map(all.rows.filter(r => r.name).map(r => [r.name!, r.trimester_stage]));
    expect(byName.get("Gestante Trimestre Um")).toBe("trimester_1");
    expect(byName.get("Gestante Trimestre Dois")).toBe("trimester_2");

    const t1 = await pool.query<{ name: string | null }>(pregnancyCareNominalQuery, [
      scope.cnes, scope.ine, "2026-06-01", "2026-06-01", 50, 0, null, null, null, null, "trimester_1",
    ]);
    expect(t1.rows.filter(r => r.name).map(r => r.name)).toEqual(["Gestante Trimestre Um"]);
  });

  it("distingue evento pós-óbito real (co_dim_tempo > dt_obito) de lançamento tardio e separa sem-CI em condições", async () => {
    await pool.query(`
      DROP SCHEMA IF EXISTS parity_pg96 CASCADE;
      CREATE SCHEMA parity_pg96;
      SET search_path TO parity_pg96, public;
      CREATE TABLE tb_cidadao (
        co_seq_cidadao bigint PRIMARY KEY, no_cidadao text, no_social text, nu_cpf text, nu_cns text,
        nu_micro_area text, no_sexo text, dt_nascimento date, st_ativo int, st_ativo_para_exibicao int,
        st_faleceu int, dt_obito date
      );
      CREATE TABLE tb_cidadao_vinculacao_equipe (
        co_cidadao bigint, nu_cnes text, nu_ine text,
        st_saida_cadastro_obito int, st_saida_cadastro_territorio int
      );
      CREATE TABLE tb_fat_cidadao_pec (co_seq_fat_cidadao_pec bigint PRIMARY KEY, co_cidadao bigint);
      CREATE TABLE tb_fat_atendimento_individual (
        co_fat_cidadao_pec bigint, co_dim_tempo bigint, dt_ultima_alteracao timestamp
      );
      CREATE TABLE tb_fat_visita_domiciliar (
        co_fat_cidadao_pec bigint, co_dim_tempo bigint, dt_ultima_alteracao timestamp
      );
      CREATE TABLE tb_fat_cad_individual (
        co_fat_cidadao_pec bigint, co_dim_tempo bigint, st_hipertensao_arterial int, st_diabete int
      );

      INSERT INTO tb_cidadao VALUES
        (1, 'Obito Sem Erro', NULL, NULL, NULL, '01', 'MASCULINO', '1950-01-01', 0, 1, 1, '2026-06-15'),
        (2, 'Obito Com Visita Posterior', NULL, NULL, NULL, '01', 'FEMININO', '1948-05-01', 0, 1, 1, '2026-06-15'),
        (3, 'Ativo Sem CI', NULL, NULL, NULL, '01', 'MASCULINO', '1986-01-01', 1, 1, 0, NULL),
        (4, 'Ativo CI Sem Condicao', NULL, NULL, NULL, '01', 'FEMININO', '1985-01-01', 1, 1, 0, NULL);

      INSERT INTO tb_cidadao_vinculacao_equipe VALUES
        (1, '2402750', '0000181498', 1, 0),
        (2, '2402750', '0000181498', 1, 0),
        (3, '2402750', '0000181498', 0, 0),
        (4, '2402750', '0000181498', 0, 0);

      INSERT INTO tb_fat_cidadao_pec VALUES (1, 1), (2, 2), (3, 3), (4, 4);

      -- Pessoa 1: evento ocorreu ANTES do óbito (20260601 <= 2026-06-15), digitado tardiamente em julho: NÃO deve entrar!
      INSERT INTO tb_fat_atendimento_individual VALUES (1, 20260601, '2026-07-05 10:00:00');
      -- Pessoa 2: visita ocorreu DEPOIS do óbito (20260620 > 2026-06-15): DEVE entrar!
      INSERT INTO tb_fat_visita_domiciliar VALUES (2, 20260620, '2026-06-21 10:00:00');
      -- Pessoa 4 tem CI sem condição marcada; Pessoa 3 não tem CI.
      INSERT INTO tb_fat_cad_individual VALUES (4, 20260501, 0, 0);
    `);

    const postDeath = await pool.query<{ name: string; event_day: number }>(`
      SELECT c.no_cidadao AS name, ev.day::int AS event_day
      FROM tb_cidadao c
      JOIN tb_fat_cidadao_pec cp ON cp.co_cidadao = c.co_seq_cidadao
      JOIN LATERAL (
        SELECT f.co_dim_tempo AS day FROM tb_fat_atendimento_individual f
        WHERE f.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec AND f.co_dim_tempo > to_char(c.dt_obito::date, 'YYYYMMDD')::int
        UNION ALL
        SELECT v.co_dim_tempo AS day FROM tb_fat_visita_domiciliar v
        WHERE v.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec AND v.co_dim_tempo > to_char(c.dt_obito::date, 'YYYYMMDD')::int
      ) ev ON true
      WHERE c.dt_obito IS NOT NULL
    `);
    expect(postDeath.rows).toEqual([{ name: "Obito Com Visita Posterior", event_day: 20260620 }]);

    const condicoes = await pool.query<{ name: string; ci_status: string }>(`
      SELECT c.no_cidadao AS name,
        CASE
          WHEN ci.co_dim_tempo IS NULL THEN 'CI ausente na base local'
          WHEN coalesce(ci.st_hipertensao_arterial,0)=1 OR coalesce(ci.st_diabete,0)=1 THEN 'Com condição marcada'
          ELSE 'CI sem condição marcada'
        END AS ci_status
      FROM tb_cidadao c
      LEFT JOIN tb_fat_cidadao_pec cp ON cp.co_cidadao = c.co_seq_cidadao
      LEFT JOIN tb_fat_cad_individual ci ON ci.co_fat_cidadao_pec = cp.co_seq_fat_cidadao_pec
      WHERE c.st_ativo = 1
      ORDER BY c.co_seq_cidadao
    `);
    expect(condicoes.rows).toEqual([
      { name: "Ativo Sem CI", ci_status: "CI ausente na base local" },
      { name: "Ativo CI Sem Condicao", ci_status: "CI sem condição marcada" },
    ]);
  });
});
