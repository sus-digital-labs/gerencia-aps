// Fixtures sintéticas do PEC em PostgreSQL 9.6, compartilhadas pelos testes opt-in.
// Nenhum dado real: CPF/CNS são gerados com dígito verificador válido e nomes são fictícios.
export function makeCpf(base9: number): string {
  const digits = String(base9).padStart(9, "0").slice(-9).split("").map(Number);
  if (digits.every(d => d === digits[0])) digits[8] = (digits[8] + 1) % 10;
  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) sum1 += digits[i] * (10 - i);
  const d1 = ((sum1 * 10) % 11) % 10;
  let sum2 = d1 * 2;
  for (let i = 0; i < 9; i += 1) sum2 += digits[i] * (11 - i);
  const d2 = ((sum2 * 10) % 11) % 10;
  return `${digits.join("")}${d1}${d2}`;
}

export function makeCns(seed: number): string {
  // Generates a valid 15-digit CNS starting with '7'
  const base14 = `7000${String(seed).padStart(10, "0")}`;
  const digits = base14.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i += 1) sum += digits[i] * (15 - i);
  const rem = sum % 11;
  if (rem === 0) return `${base14}0`;
  const last = 11 - rem;
  if (last <= 9) return `${base14}${last}`;
  return makeCns(seed + 1);
}

export const dayKey = (iso: string) => Number(iso.replaceAll("-", ""));

export const schemaSql = `
DROP SCHEMA IF EXISTS m1_pg96 CASCADE;
CREATE SCHEMA m1_pg96;
SET search_path TO m1_pg96, public;

CREATE TABLE tb_dim_tempo (co_seq_dim_tempo bigint PRIMARY KEY, dt_registro date);
CREATE TABLE tb_unidade_saude (co_seq_unidade_saude bigint PRIMARY KEY, nu_cnes text);
CREATE TABLE tb_tipo_equipe (co_seq_tipo_equipe bigint PRIMARY KEY, nu_ms text);
CREATE TABLE tb_equipe (co_seq_equipe bigint PRIMARY KEY, co_unidade_saude bigint, nu_ine text, tp_equipe bigint, st_ativo int);
CREATE TABLE tb_dim_unidade_saude (co_seq_dim_unidade_saude bigint PRIMARY KEY, nu_cnes text);
CREATE TABLE tb_dim_equipe (co_seq_dim_equipe bigint PRIMARY KEY, nu_ine text);
CREATE TABLE tb_dim_cbo (co_seq_dim_cbo bigint PRIMARY KEY, nu_cbo text);
CREATE TABLE tb_cbo (co_cbo bigint PRIMARY KEY, co_cbo_2002 text);
CREATE TABLE tb_dim_profissional (co_seq_dim_profissional bigint PRIMARY KEY, nu_cns text);
CREATE TABLE tb_dim_tipo_ficha (co_seq_dim_tipo_ficha bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_tipo_atendimento (co_seq_dim_tipo_atendimento bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_tipo_participacao_atend (co_seq_dim_tp_particip_atend bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_tipo_atividade (co_seq_dim_tipo_atividade bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_desfecho_visita (co_seq_dim_desfecho_visita bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_cid (co_seq_dim_cid bigint PRIMARY KEY, nu_cid text);
CREATE TABLE tb_cid10 (co_cid10 bigint PRIMARY KEY, nu_cid10 text);
CREATE TABLE tb_dim_ciap (co_seq_dim_ciap bigint PRIMARY KEY, nu_ciap text);
CREATE TABLE tb_ciap (co_seq_ciap bigint PRIMARY KEY, co_ciap text);
CREATE TABLE tb_dim_procedimento (co_seq_dim_procedimento bigint PRIMARY KEY, co_proced text);
CREATE TABLE tb_proced (co_seq_proced bigint PRIMARY KEY, co_proced text, dt_competencia text, st_ativo int);
CREATE TABLE rl_proced_cbo (co_proced bigint, co_cbo bigint, dt_competencia text, st_ativo int);
CREATE TABLE tb_dim_imunobiologico (co_seq_dim_imunobiologico bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_dose_imunobiologico (co_seq_dim_dose_imunobiologico bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_estrategia_vacinacao (co_seq_dim_estrategia_vacnacao bigint PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_imunobiologico_fabrcnt (co_seq_dim_imunobiol_fabrc bigint PRIMARY KEY, no_fabricante text);

CREATE TABLE tb_cidadao (co_seq_cidadao bigint PRIMARY KEY, no_cidadao text, no_social text, no_mae text, dt_nascimento date, nu_micro_area text);
CREATE TABLE ta_cidadao (
  co_seq_tacidadao bigint PRIMARY KEY, co_seq_cidadao bigint, co_tipo_auditoria char(1), dt_auditoria timestamp,
  st_ativo int, st_fora_area int, st_faleceu int, dt_obito date, dt_nascimento date,
  nu_cpf text, nu_cns text, no_cidadao text, no_sexo text, tp_identidade_genero text, st_infrm_identidade_genero int
);
CREATE TABLE ta_cidadao_vinculacao_equipe (
  co_seq_tacidadaovinculacaoequp bigint PRIMARY KEY, co_cidadao bigint, co_tipo_auditoria char(1), dt_auditoria timestamp,
  nu_cnes text, nu_ine text, st_usar_cadastro_individual int, st_saida_cadastro_obito int, st_saida_cadastro_territorio int,
  co_unico_cadastro_individual text, dt_atualizacao_cadastro timestamp
);
CREATE TABLE tb_fat_cidadao_pec (
  co_seq_fat_cidadao_pec bigint PRIMARY KEY, co_cidadao bigint, nu_cpf_cidadao text, nu_cns text,
  st_deletar int, co_dim_tempo_nascimento bigint
);
CREATE TABLE tb_prontuario (co_seq_prontuario bigint PRIMARY KEY, co_cidadao bigint);
CREATE TABLE tb_atend (co_seq_atend bigint PRIMARY KEY, co_prontuario bigint, st_atend int);
CREATE TABLE tb_atend_prof (co_seq_atend_prof bigint PRIMARY KEY, co_atend bigint, dt_inicio timestamp, st_cancelado int);
CREATE TABLE ta_problema (
  co_seq_taproblema bigint PRIMARY KEY, co_seq_problema bigint, co_tipo_auditoria char(1), dt_auditoria timestamp,
  nu_uuid_problema text, co_ultimo_problema_evolucao bigint, co_prontuario bigint, co_unico_problema text, co_ciap bigint, co_cid10 bigint
);
CREATE TABLE ta_problema_evolucao (
  co_seq_taproblemaevolucao bigint PRIMARY KEY, co_seq_problema_evolucao bigint, co_tipo_auditoria char(1), dt_auditoria timestamp,
  co_situacao_problema int, co_atend_prof bigint, co_unico_problema text, co_sequencial_evolucao int, dt_inicio_problema date, dt_fim_problema date
);
CREATE TABLE ta_pre_natal (
  co_seq_taprenatal bigint PRIMARY KEY, co_seq_pre_natal bigint, co_tipo_auditoria char(1), dt_auditoria timestamptz,
  co_problema bigint, co_prontuario bigint, dt_ultima_menstruacao timestamptz, dt_desfecho timestamptz,
  co_unico_pre_natal text, tp_fonte_idade_gestacional text
);
CREATE TABLE ta_atend_prof_pre_natal (co_atend_prof_pre_natal bigint, co_unico_pre_natal text);
CREATE TABLE ta_medicao (
  co_seq_tamedicao bigint PRIMARY KEY, co_seq_medicao bigint, co_tipo_auditoria char(1), dt_auditoria timestamptz,
  dt_medicao timestamptz, co_atend_prof bigint, dt_ultima_menstruacao timestamptz, nu_medicao_ig_semanas text, nu_medicao_ig_dias text
);
CREATE TABLE ta_exame_requisitado (
  co_seq_taexamerequisitado bigint PRIMARY KEY, co_seq_exame_requisitado bigint, co_tipo_auditoria char(1), dt_auditoria timestamptz,
  co_prontuario bigint, dt_realizacao timestamp, dt_solicitacao timestamp
);
CREATE TABLE ta_exame_prenatal (
  co_seq_taexameprenatal bigint PRIMARY KEY, co_seq_exame_prenatal bigint, co_tipo_auditoria char(1), dt_auditoria timestamptz,
  co_exame_requisitado bigint, qt_semana_gestacional_eco int, qt_dia_gestacional_eco int, dt_provavel_parto_eco date
);

CREATE TABLE tb_fat_cad_individual (nu_uuid_ficha text, co_fat_cidadao_pec bigint, st_recusa_cadastro int, co_dim_tempo bigint);
CREATE TABLE tb_fat_atendimento_individual (
  co_seq_fat_atd_ind bigint PRIMARY KEY, co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_tipo_atendimento bigint, co_dim_cbo_1 bigint, co_dim_profissional_1 bigint, co_dim_unidade_saude_1 bigint,
  co_dim_equipe_1 bigint, co_dim_tp_particip_cidadao bigint, dt_nascimento date, nu_cpf_cidadao text, nu_cns text,
  nu_uuid_ficha text, nu_atendimento int, nu_peso double precision, nu_altura double precision,
  nu_pressao_sistolica double precision, nu_pressao_diastolica double precision,
  ds_filtro_ciaps text, ds_filtro_cids text, ds_filtro_proced_avaliados text, ds_filtro_proced_solicitados text,
  co_dim_tempo_dum bigint, nu_idade_gestacional_semanas int
);
CREATE TABLE tb_fat_atd_ind_problemas (
  co_fat_atd_ind bigint, co_fat_cidadao_pec bigint, co_dim_tempo bigint, nu_uuid_problema text,
  co_dim_cid bigint, co_dim_ciap bigint, st_avaliado numeric
);
CREATE TABLE tb_fat_atd_ind_procedimentos (
  co_fat_atd_ind bigint, co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_profissional_1 bigint, co_dim_cbo_1 bigint, co_dim_unidade_saude_1 bigint,
  co_dim_procedimento_avaliado bigint, co_dim_procedimento_solicitado bigint, nu_uuid_ficha text, nu_atendimento int
);
CREATE TABLE tb_fat_atd_ind_exames (
  co_fat_atd_ind bigint, co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_profissional_1 bigint, co_dim_cbo_1 bigint, co_dim_unidade_saude_1 bigint,
  co_dim_procedimento bigint, nu_uuid_ficha text, nu_atendimento int, dt_realizacao date
);
CREATE TABLE tb_fat_proced_atend (
  co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint, co_dim_unidade_saude bigint,
  co_dim_cbo bigint, co_dim_profissional bigint, dt_nascimento date, nu_cpf_cidadao text, nu_cns text,
  nu_uuid_ficha text, nu_atendimento int, nu_peso double precision, nu_altura double precision,
  nu_pressao_sistolica double precision, nu_pressao_diastolica double precision, ds_filtro_procedimento text
);
CREATE TABLE tb_fat_proced_atend_proced (
  co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint, co_dim_unidade_saude bigint,
  co_dim_equipe bigint, co_dim_cbo bigint, co_dim_profissional bigint, co_dim_procedimento bigint,
  dt_nascimento date, nu_uuid_ficha text, nu_atendimento int
);
CREATE TABLE tb_fat_visita_domiciliar (
  co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint, co_dim_unidade_saude bigint,
  co_dim_cbo bigint, co_dim_profissional bigint, co_dim_desfecho_visita bigint, dt_nascimento date,
  nu_cpf_cidadao text, nu_cns text, nu_uuid_ficha text, st_acomp_recem_nascido int, st_acomp_crianca int,
  st_mot_vis_cad_att int, st_mot_vis_visita_periodica int, st_mot_vis_busca_ativa int, st_mot_vis_acompanhamento int,
  st_mot_vis_egresso_internacao int, st_mot_vis_ctrl_ambnte_vetor int, st_mot_vis_convte_atvidd_cltva int,
  st_mot_vis_orintacao_prevncao int, st_mot_vis_outros int, nu_peso double precision, nu_altura double precision,
  nu_medicao_pressao_arterial text
);
CREATE TABLE tb_fat_atividade_coletiva (
  co_seq_fat_atividade_coletiva bigint PRIMARY KEY, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_tipo_atividade bigint, co_dim_unidade_saude bigint, co_dim_profissional bigint, co_dim_cbo bigint,
  co_dim_procedimento bigint, nu_uuid_ficha text, ds_filtro_pratica_em_saude text
);
CREATE TABLE tb_fat_atvdd_coletiva_part (
  co_fat_atividade_coletiva bigint, co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_tipo_atividade bigint, co_dim_unidade_saude bigint, co_dim_profissional bigint, co_dim_cbo bigint,
  nu_uuid_ficha text, dt_participante_nascimento date, nu_cpf_participante text, nu_participante_cns text,
  nu_participante_peso double precision, nu_participante_altura double precision
);
CREATE TABLE tb_fat_atvdd_coletiva_propart (
  co_fat_atividade_coletiva bigint, co_dim_profssinal_participante bigint, co_dim_cbo_participante bigint
);
CREATE TABLE tb_fat_atvdd_coletiva_ext (
  co_fat_atividade_coletiva bigint, co_dim_tempo bigint, st_prat_saude_antropometria int, co_dim_procedimento bigint
);
CREATE TABLE tb_fat_vacinacao (
  co_seq_fat_vacinacao bigint PRIMARY KEY, co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_tipo_ficha bigint,
  co_dim_unidade_saude bigint, co_dim_profissional bigint, dt_nascimento date, nu_cpf_cidadao text, nu_cns text,
  nu_uuid_ficha text, nu_atendimento int
);
CREATE TABLE tb_fat_vacinacao_vacina (
  co_fat_vacinacao bigint, co_dim_tempo_vacina_aplicada bigint, co_dim_unidade_saude bigint,
  co_dim_profissional bigint, co_dim_imunobiologico bigint, co_dim_dose_imunobiologico bigint,
  co_dim_estrategia_vacinacao bigint, co_dim_imunobiologico_fabrc bigint, nu_uuid_ficha text, nu_atendimento int,
  no_lote text, st_registro_anterior int, st_aplicado_exterior int
);
CREATE TABLE tb_fat_atendimento_odonto (
  co_fat_cidadao_pec bigint, co_dim_tempo bigint, co_dim_unidade_saude_1 bigint, co_dim_cbo_1 bigint,
  co_dim_profissional_1 bigint, dt_nascimento date, nu_cpf_cidadao text, nu_cns text,
  nu_uuid_ficha text, nu_atendimento int
);
`;

export const baseSeeds = `
SET search_path TO m1_pg96, public;
INSERT INTO tb_dim_tempo (co_seq_dim_tempo, dt_registro)
SELECT to_char(d, 'YYYYMMDD')::bigint, d::date
FROM generate_series('1945-01-01'::date, '2026-10-31'::date, interval '1 day') d;

INSERT INTO tb_unidade_saude VALUES (1, '2402750');
INSERT INTO tb_dim_unidade_saude VALUES (1, '2402750');
INSERT INTO tb_tipo_equipe VALUES (1, '70'), (2, '76');
INSERT INTO tb_equipe VALUES (1, 1, '0000181498', 1, 1), (2, 1, '0000181499', 2, 1);
INSERT INTO tb_dim_equipe VALUES (1, '0000181498'), (2, '0000181499');

INSERT INTO tb_dim_cbo VALUES
  (1, '223565'), -- Enfermeiro ESF
  (2, '225142'), -- Medico ESF
  (3, '515105'), -- ACS
  (4, '223415'), -- Farmaceutico (C4 HbA1c >= 2026-07)
  (5, '322405'), -- TSB (PA e odonto C3, NAO antropometria C2/C3)
  (6, '223208'); -- Cirurgiao-dentista

INSERT INTO tb_dim_profissional VALUES (1, '${makeCns(1)}');
INSERT INTO tb_dim_tipo_ficha VALUES (4, '4'), (6, '6'), (7, '7'), (8, '8'), (9, '9'), (14, '14');
INSERT INTO tb_dim_tipo_atendimento VALUES (1, '1'), (2, '2');
INSERT INTO tb_dim_tipo_participacao_atend VALUES (1, '1'), (2, '2');
INSERT INTO tb_dim_tipo_atividade VALUES (5, '05'), (6, '06');
INSERT INTO tb_dim_desfecho_visita VALUES (1, '1'), (2, '2'), (3, '3'), (4, '-');

INSERT INTO tb_dim_cid VALUES (1, 'E11'), (2, 'I10'), (3, 'Z340'), (4, 'O030'), (5, 'Z300'), (6, 'Z390');
INSERT INTO tb_cid10 VALUES (1, 'E11'), (2, 'I10'), (3, 'Z340'), (4, 'O030'), (5, 'Z300'), (6, 'Z390');
INSERT INTO tb_dim_ciap VALUES (1, 'T90'), (2, 'K86'), (3, 'W78'), (4, 'W82'), (5, 'ABP004'), (6, 'W10');
INSERT INTO tb_ciap VALUES (1, 'T90'), (2, 'K86'), (3, 'W78'), (4, 'W82'), (5, 'ABP004'), (6, 'W10');

INSERT INTO tb_dim_procedimento VALUES
  (1, '0202010503'), -- HbA1c
  (2, '0301040095'), -- Avaliacao pes
  (3, '0301100039'), -- PA
  (4, '0101040024'), -- Antropometria
  (5, '0301010250'), -- Teleconsulta
  (6, '0201020084'), -- Autocoleta HPV (ADMINISTRATIVO sem rl_proced_cbo)
  (7, '0202100251'), -- HPV molecular 60m >= 2026-01
  (8, '0201020033'), -- Citopatologico
  (9, '0204030188'), -- Mamografia
  (10, '0214010074'), -- Sifilis
  (11, '0214010040'), -- HIV
  (12, '0214010104'), -- HBV
  (13, '0214010090'); -- HCV

INSERT INTO tb_dim_imunobiologico VALUES
  (1, '33'), (2, '77'), (3, '67'), (4, '57'),
  (5, '29'), (6, '43'), (7, '24'), (8, '26');
INSERT INTO tb_dim_dose_imunobiologico VALUES (1, '1'), (2, '2'), (8, '8'), (9, '9'), (10, '10');
INSERT INTO tb_dim_estrategia_vacinacao VALUES (1, '1');
INSERT INTO tb_dim_imunobiologico_fabrcnt VALUES (1, 'Butantan');
`;

