import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { baseSeeds, dayKey, makeCpf, schemaSql } from "./pec-pg96-fixtures";
import { pregnancyCareCtes } from "./pec-maternal-pregnancy";

// Executa a CTE de produção da C3 (pregnancyCareCtes) no PostgreSQL 9.6 sintético.
// Nenhum dado real: pessoas, CPF e CNS são fictícios e vivem só neste banco descartável.
const pgUrl = process.env.SUS_TEST_PG96_URL;
const scope = { cnes: "2402750", ine: "0000181498" };
const from = "2026-06-01";
const to = "2026-06-01";

type Row = { person: number; episode: number; dum: string | null };

describe.skipIf(!pgUrl)("C3 · seleção de DUM na CTE de produção (PostgreSQL 9.6)", () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: pgUrl, max: 2, options: "-c search_path=m1_pg96,public" });
    await pool.query("SELECT 1");
  });

  afterAll(async () => { await pool?.end(); });

  beforeEach(async () => {
    await pool.query(schemaSql);
    await pool.query(baseSeeds);
  });

  const episodes = async (cte = "candidate_episodes") =>
    (await pool.query<Row>(`${pregnancyCareCtes}
      SELECT person::int AS person, episode::int AS episode, dum::text AS dum FROM ${cte} ORDER BY person, dum`, [scope.cnes, scope.ine, from, to])).rows;

  // Pessoa 50: DUM explícita mais recente fora da janela (2026-08-20 > assessed_on 2026-06-20)
  // e alternativa válida anterior (IG 10 semanas em 2026-03-10 => 2025-12-30).
  it("candidato prioritário inválido não elimina a alternativa válida da mesma fonte", async () => {
    const cpf = makeCpf(500000001);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES (50, 'Gestante Fictícia A', NULL, NULL, '1990-01-01', '01');
      INSERT INTO ta_cidadao VALUES (50, 50, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-01-01', '${cpf}', NULL, 'Gestante Fictícia A', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES (50, 50, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-50', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES (50, 50, '${cpf}', NULL, 0, ${dayKey("1990-01-01")});
      INSERT INTO tb_prontuario VALUES (50, 50);
      INSERT INTO ta_problema VALUES (50, 50, 'I', '2026-03-01', 'p-50', 50, 50, 'up-50', 3, 3);
      INSERT INTO ta_pre_natal VALUES (50, 50, 'I', '2026-03-01', 50, 50, NULL, NULL, 'pn-50', NULL);
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (500, 50, 20260310, 4, 1, 1, 1, 1, 1, '1990-01-01', '${cpf}', 'f-50-ig', 1, NULL, 10),
        (501, 50, 20260620, 4, 1, 1, 1, 1, 1, '1990-01-01', '${cpf}', 'f-50-dum', 1, 20260820, NULL);
    `);

    const rows = await episodes();
    expect(rows.filter(row => row.person === 50)).toEqual([{ person: 50, episode: 50, dum: "2025-12-30" }]);

    // A implementação anterior (ORDER BY/LIMIT 1 antes da validação) escolhia a DUM futura e perdia o episódio.
    const legacy = await pool.query<{ dum: string; valid: boolean }>(`
      WITH legacy AS (
        SELECT coalesce(dd.dt_registro::date, dt.dt_registro::date - (f.nu_idade_gestacional_semanas * 7)) AS dum
        FROM tb_fat_cidadao_pec fp
        JOIN tb_fat_atendimento_individual f ON f.co_fat_cidadao_pec = fp.co_seq_fat_cidadao_pec
        JOIN tb_dim_tempo dt ON dt.co_seq_dim_tempo = f.co_dim_tempo
          AND dt.co_seq_dim_tempo::text = to_char(dt.dt_registro, 'YYYYMMDD')
        LEFT JOIN tb_dim_tempo dd ON f.co_dim_tempo_dum IS NOT NULL AND f.co_dim_tempo_dum <> 30001231
          AND dd.co_seq_dim_tempo = f.co_dim_tempo_dum
          AND dd.co_seq_dim_tempo::text = to_char(dd.dt_registro, 'YYYYMMDD')
        WHERE fp.co_cidadao = 50 AND coalesce(fp.st_deletar, 0) = 0
          AND dt.dt_registro::date BETWEEN '2026-06-20'::date - 300 AND '2026-06-20'::date
          AND (dd.dt_registro IS NOT NULL OR f.nu_idade_gestacional_semanas BETWEEN 1 AND 45)
        ORDER BY (dd.dt_registro IS NOT NULL) DESC, dt.dt_registro DESC, f.co_seq_fat_atd_ind DESC
        LIMIT 1
      )
      SELECT dum::text, (dum BETWEEN '1990-01-01'::date AND '2026-06-20'::date) AS valid FROM legacy`);
    expect(legacy.rows[0]).toEqual({ dum: "2026-08-20", valid: false });
  });

  it("sentinela 30001231 não vira data e cede lugar à idade gestacional válida", async () => {
    const cpf = makeCpf(500000002);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES (51, 'Gestante Fictícia B', NULL, NULL, '1991-02-02', '01');
      INSERT INTO ta_cidadao VALUES (51, 51, 'I', '2024-01-01', 1, 0, 0, NULL, '1991-02-02', '${cpf}', NULL, 'Gestante Fictícia B', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES (51, 51, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-51', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES (51, 51, '${cpf}', NULL, 0, ${dayKey("1991-02-02")});
      INSERT INTO tb_prontuario VALUES (51, 51);
      INSERT INTO ta_problema VALUES (51, 51, 'I', '2026-02-01', 'p-51', 51, 51, 'up-51', 3, 3);
      INSERT INTO ta_pre_natal VALUES (51, 51, 'I', '2026-02-01', 51, 51, NULL, NULL, 'pn-51', NULL);
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (510, 51, 20260201, 4, 1, 1, 1, 1, 1, '1991-02-02', '${cpf}', 'f-51-sentinela', 1, 30001231, 40),
        (511, 51, 20260501, 4, 1, 1, 1, 1, 1, '1991-02-02', '${cpf}', 'f-51-ig50', 1, 30001231, 50),
        (512, 51, 20260610, 4, 1, 1, 1, 1, 1, '1991-02-02', '${cpf}', 'f-51-cut', 1, NULL, NULL);
    `);

    const rows = await episodes();
    expect(rows.filter(row => row.person === 51)).toEqual([{ person: 51, episode: 51, dum: "2025-04-27" }]);
    expect(rows.every(row => row.dum !== "3000-12-31")).toBe(true);
  });

  it("ausência de DUM nas fontes anteriores usa o fallback válido", async () => {
    const cpf = makeCpf(500000003);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES (52, 'Gestante Fictícia C', NULL, NULL, '1992-03-03', '01');
      INSERT INTO ta_cidadao VALUES (52, 52, 'I', '2024-01-01', 1, 0, 0, NULL, '1992-03-03', '${cpf}', NULL, 'Gestante Fictícia C', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES (52, 52, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-52', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES (52, 52, '${cpf}', NULL, 0, ${dayKey("1992-03-03")});
      INSERT INTO tb_prontuario VALUES (52, 52);
      INSERT INTO ta_problema VALUES (52, 52, 'I', '2026-04-10', 'p-52', 52, 52, 'up-52', 3, 3);
      INSERT INTO ta_pre_natal VALUES (52, 52, 'I', '2026-04-10', 52, 52, NULL, NULL, 'pn-52', NULL);
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (520, 52, 20260410, 4, 1, 1, 1, 1, 1, '1992-03-03', '${cpf}', 'f-52-ig', 1, NULL, 12),
        (521, 52, 20260610, 4, 1, 1, 1, 1, 1, '1992-03-03', '${cpf}', 'f-52-cut', 1, NULL, NULL);
    `);

    const rows = await episodes();
    expect(rows.filter(row => row.person === 52)).toEqual([{ person: 52, episode: 52, dum: "2026-01-16" }]);
  });

  it("prioridade entre fontes válidas: raw_dum > med_dum > eco_dum > fat_dum", async () => {
    const cpf53 = makeCpf(500000004);
    const cpf54 = makeCpf(500000005);
    const cpf55 = makeCpf(500000006);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (53, 'Gestante Fictícia D', NULL, NULL, '1990-05-05', '01'),
        (54, 'Gestante Fictícia E', NULL, NULL, '1990-06-06', '01'),
        (55, 'Gestante Fictícia F', NULL, NULL, '1990-07-07', '01');
      INSERT INTO ta_cidadao VALUES
        (53, 53, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-05-05', '${cpf53}', NULL, 'Gestante Fictícia D', 'FEMININO', NULL, 0),
        (54, 54, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-06-06', '${cpf54}', NULL, 'Gestante Fictícia E', 'FEMININO', NULL, 0),
        (55, 55, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-07-07', '${cpf55}', NULL, 'Gestante Fictícia F', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (53, 53, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-53', '2026-01-01'),
        (54, 54, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-54', '2026-01-01'),
        (55, 55, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-55', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES
        (53, 53, '${cpf53}', NULL, 0, ${dayKey("1990-05-05")}),
        (54, 54, '${cpf54}', NULL, 0, ${dayKey("1990-06-06")}),
        (55, 55, '${cpf55}', NULL, 0, ${dayKey("1990-07-07")});
      INSERT INTO tb_prontuario VALUES (53, 53), (54, 54), (55, 55);
      INSERT INTO ta_problema VALUES
        (53, 53, 'I', '2026-01-10', 'p-53', 53, 53, 'up-53', 3, 3),
        (54, 54, 'I', '2026-02-01', 'p-54', 54, 54, 'up-54', 3, 3),
        (55, 55, 'I', '2026-01-25', 'p-55', 55, 55, 'up-55', 3, 3);
      INSERT INTO ta_pre_natal VALUES
        (53, 53, 'I', '2026-01-10', 53, 53, '2026-01-10 12:00:00-03', NULL, 'pn-53', 'DUM'),
        (54, 54, 'I', '2026-02-01', 54, 54, NULL, NULL, 'pn-54', NULL),
        (55, 55, 'I', '2026-01-25', 55, 55, NULL, NULL, 'pn-55', NULL);

      -- Medições com DUM (med_dum) para 53 e 54.
      INSERT INTO tb_atend VALUES (530, 53, 4), (540, 54, 4);
      INSERT INTO tb_atend_prof VALUES (530, 530, '2026-01-20 09:00', 0), (540, 540, '2026-02-10 09:00', 0);
      INSERT INTO ta_medicao VALUES
        (530, 530, 'I', '2026-01-20 12:00:00-03', '2026-01-20 12:00:00-03', 530, '2026-01-05 12:00:00-03', NULL, NULL),
        (540, 540, 'I', '2026-02-10 12:00:00-03', '2026-02-10 12:00:00-03', 540, '2026-02-01 12:00:00-03', NULL, NULL);

      -- Exames com IG (eco_dum) para 53, 54 e 55.
      INSERT INTO ta_exame_requisitado VALUES
        (530, 530, 'I', '2026-01-25', 53, '2026-01-25', '2026-01-20'),
        (540, 540, 'I', '2026-02-15', 54, '2026-02-15', '2026-02-10'),
        (550, 550, 'I', '2026-01-25', 55, '2026-01-25', '2026-01-20');
      INSERT INTO ta_exame_prenatal VALUES
        (530, 530, 'I', '2026-01-25', 530, 3, 0, NULL),
        (540, 540, 'I', '2026-02-15', 540, 3, 0, NULL),
        (550, 550, 'I', '2026-01-25', 550, 3, 0, NULL);

      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (530, 53, 20260201, 4, 1, 1, 1, 1, 1, '1990-05-05', '${cpf53}', 'f-53-ig', 1, NULL, 8),
        (540, 54, 20260220, 4, 1, 1, 1, 1, 1, '1990-06-06', '${cpf54}', 'f-54-ig', 1, NULL, 8),
        (550, 55, 20260220, 4, 1, 1, 1, 1, 1, '1990-07-07', '${cpf55}', 'f-55-ig', 1, NULL, 8),
        (531, 53, 20260610, 4, 1, 1, 1, 1, 1, '1990-05-05', '${cpf53}', 'f-53-cut', 1, NULL, NULL);
    `);

    const rows = await episodes();
    expect(rows.find(row => row.person === 53)?.dum).toBe("2026-01-10"); // raw vence med/eco/fat
    expect(rows.find(row => row.person === 54)?.dum).toBe("2026-02-01"); // med vence eco/fat
    expect(rows.find(row => row.person === 55)?.dum).toBe("2026-01-04"); // eco vence fat
  });

  it("limites temporais do contrato: DUM futura ou anterior ao nascimento não cria episódio", async () => {
    const cpf56 = makeCpf(500000007);
    const cpf57 = makeCpf(500000008);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES
        (56, 'Gestante Fictícia G', NULL, NULL, '1990-08-08', '01'),
        (57, 'Gestante Fictícia H', NULL, NULL, '1990-09-09', '01');
      INSERT INTO ta_cidadao VALUES
        (56, 56, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-08-08', '${cpf56}', NULL, 'Gestante Fictícia G', 'FEMININO', NULL, 0),
        (57, 57, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-09-09', '${cpf57}', NULL, 'Gestante Fictícia H', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES
        (56, 56, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-56', '2026-01-01'),
        (57, 57, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-57', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES
        (56, 56, '${cpf56}', NULL, 0, ${dayKey("1990-08-08")}),
        (57, 57, '${cpf57}', NULL, 0, ${dayKey("1990-09-09")});
      INSERT INTO tb_prontuario VALUES (56, 56), (57, 57);
      INSERT INTO ta_problema VALUES
        (56, 56, 'I', '2026-06-01', 'p-56', 56, 56, 'up-56', 3, 3),
        (57, 57, 'I', '2026-06-01', 'p-57', 57, 57, 'up-57', 3, 3);
      INSERT INTO ta_pre_natal VALUES
        (56, 56, 'I', '2026-06-01', 56, 56, NULL, NULL, 'pn-56', NULL),
        (57, 57, 'I', '2026-06-01', 57, 57, NULL, NULL, 'pn-57', NULL);
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento, co_dim_tempo_dum, nu_idade_gestacional_semanas
      ) VALUES
        (560, 56, 20260610, 4, 1, 1, 1, 1, 1, '1990-08-08', '${cpf56}', 'f-56-futura', 1, 20260820, NULL),
        (570, 57, 20260610, 4, 1, 1, 1, 1, 1, '1990-09-09', '${cpf57}', 'f-57-antiga', 1, 19800101, NULL);
    `);

    const rows = await episodes();
    expect(rows.filter(row => row.person === 56 || row.person === 57)).toEqual([]);
  });

  it("separação de episódios: dois ciclos válidos e distintos da mesma pessoa", async () => {
    const cpf = makeCpf(500000009);
    await pool.query(`
      SET search_path TO m1_pg96, public;
      INSERT INTO tb_cidadao VALUES (58, 'Gestante Fictícia I', NULL, NULL, '1990-10-10', '01');
      INSERT INTO ta_cidadao VALUES (58, 58, 'I', '2024-01-01', 1, 0, 0, NULL, '1990-10-10', '${cpf}', NULL, 'Gestante Fictícia I', 'FEMININO', NULL, 0);
      INSERT INTO ta_cidadao_vinculacao_equipe VALUES (58, 58, 'I', '2024-01-01', '2402750', '0000181498', 1, 0, 0, 'cad-58', '2026-01-01');
      INSERT INTO tb_fat_cidadao_pec VALUES (58, 58, '${cpf}', NULL, 0, ${dayKey("1990-10-10")});
      INSERT INTO tb_prontuario VALUES (58, 58);
      INSERT INTO ta_problema VALUES
        (580, 580, 'I', '2025-01-10', 'p-58-1', 580, 58, 'up-58-1', 3, 3),
        (581, 581, 'I', '2026-03-01', 'p-58-2', 581, 58, 'up-58-2', 3, 3);
      INSERT INTO ta_pre_natal VALUES
        (580, 580, 'I', '2025-01-10', 580, 58, '2025-01-10 12:00:00-03', '2025-10-10 12:00:00-03', 'pn-58-1', 'DUM'),
        (581, 581, 'I', '2026-03-01', 581, 58, '2026-03-01 12:00:00-03', NULL, 'pn-58-2', 'DUM');
      -- Atendimento apenas para fixar a data de corte da fonte local (a DUM vem do pré-natal).
      INSERT INTO tb_fat_atendimento_individual (
        co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
        co_dim_cbo_1, co_dim_profissional_1, co_dim_unidade_saude_1, co_dim_equipe_1,
        dt_nascimento, nu_cpf_cidadao, nu_uuid_ficha, nu_atendimento
      ) VALUES
        (580, 58, 20260610, 4, 1, 1, 1, 1, 1, '1990-10-10', '${cpf}', 'f-58-cut', 1);
    `);

    const rows = (await episodes("grouped_episodes")).filter(row => row.person === 58);
    expect(rows).toHaveLength(2);
    expect(rows.map(row => row.dum)).toEqual(["2025-01-10", "2026-03-01"]);
  });
});
