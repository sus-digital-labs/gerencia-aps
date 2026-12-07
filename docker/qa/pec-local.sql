CREATE TABLE tb_dim_tipo_glicemia (co_seq_dim_tipo_glicemia int, ds_tipo_glicemia text);
CREATE TABLE tb_dim_turno (co_seq_dim_turno int PRIMARY KEY, nu_identificador text, ds_turno text);
INSERT INTO tb_dim_turno VALUES (41, '1', 'Manhã'), (42, '2', 'Tarde'), (43, '3', 'Noite');
-- Synthetic subset of the PEC 9.6 schema for the read-only local journeys.
CREATE TABLE tb_tipo_equipe (co_seq_tipo_equipe int PRIMARY KEY, nu_ms text);
CREATE TABLE tb_unidade_saude (co_seq_unidade_saude int PRIMARY KEY, nu_cnes text, no_unidade_saude text, st_ativo int);
CREATE TABLE tb_equipe (co_unidade_saude int, nu_ine text, no_equipe text, st_ativo int, tp_equipe int);
CREATE TABLE tb_cidadao (
  co_seq_cidadao int PRIMARY KEY, no_cidadao text, no_social text, nu_cpf text, nu_cns text,
  dt_nascimento date, dt_obito date, st_ativo_para_exibicao int, st_ativo int, st_faleceu int
);
CREATE TABLE tb_cidadao_vinculacao_equipe (
  nu_cnes text, nu_ine text, co_cidadao int, st_saida_cadastro_obito int, st_saida_cadastro_territorio int
);
CREATE TABLE tb_dim_equipe (co_seq_dim_equipe int PRIMARY KEY, nu_ine text);
CREATE TABLE tb_dim_unidade_saude (co_seq_dim_unidade_saude int PRIMARY KEY, nu_cnes text);
CREATE TABLE tb_dim_cbo (co_seq_dim_cbo int PRIMARY KEY, nu_cbo text);
CREATE TABLE tb_dim_tipo_ficha (co_seq_dim_tipo_ficha int PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_tipo_atendimento (co_seq_dim_tipo_atendimento int PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_dim_profissional (co_seq_dim_profissional int PRIMARY KEY, nu_cns text);
CREATE TABLE tb_fat_cidadao_pec (co_seq_fat_cidadao_pec int PRIMARY KEY, co_cidadao int);
CREATE TABLE tb_dim_tempo (co_seq_dim_tempo int PRIMARY KEY, dt_registro date);
CREATE TABLE tb_dim_procedimento (co_seq_dim_procedimento int PRIMARY KEY, co_proced text);
CREATE TABLE tb_fat_atendimento_individual (
  co_dim_tempo int, nu_uuid_ficha text, nu_atendimento int, co_dim_tipo_atendimento int,
  co_dim_equipe_1 int, co_dim_unidade_saude_1 int, co_dim_cbo_1 int, co_dim_tipo_ficha int,
  co_dim_profissional_1 int, co_fat_cidadao_pec int
);
CREATE TABLE tb_fat_atend_odonto_proced (
  co_dim_tempo int, nu_uuid_ficha text, nu_atendimento int, co_dim_procedimento int, qt_procedimentos int,
  co_dim_equipe_1 int, co_dim_unidade_saude_1 int, co_dim_cbo_1 int, co_dim_tipo_ficha int,
  co_dim_profissional_1 int, co_fat_cidadao_pec int
);
CREATE TABLE tb_fat_atividade_coletiva (co_dim_tempo int);

INSERT INTO tb_tipo_equipe VALUES (1, '70'), (2, '71'), (3, '72');
INSERT INTO tb_unidade_saude VALUES (1, '9900001', 'Unidade sintética A', 1), (2, '9900002', 'Unidade sintética B', 1);
INSERT INTO tb_equipe VALUES (1, '9900000001', 'Equipe sintética APS', 1, 1),
  (2, '9900000002', 'Equipe sintética Bucal', 1, 2), (2, '9900000003', 'Equipe sintética Multi', 1, 3),
  (1, '9900000004', 'Equipe inativa', 0, 1);
INSERT INTO tb_cidadao
  SELECT i, 'Registro sintético ' || lpad(i::text, 2, '0'), NULL, NULL, NULL, DATE '2000-01-01', NULL, 1, 1, 0
  FROM generate_series(1, 53) i;
UPDATE tb_cidadao SET nu_cns = '700000000000005' WHERE co_seq_cidadao = 1;
UPDATE tb_cidadao SET nu_cns = '700000000000013', no_social = 'Nome social sintético 02' WHERE co_seq_cidadao = 2;
UPDATE tb_cidadao SET st_faleceu = 1 WHERE co_seq_cidadao = 52;
INSERT INTO tb_cidadao_vinculacao_equipe SELECT '9900001', '9900000001', i, 0, 0 FROM generate_series(1, 52) i;
INSERT INTO tb_cidadao_vinculacao_equipe VALUES ('9900002', '9900000002', 53, 0, 0);
INSERT INTO tb_dim_equipe VALUES (1, '9900000001'), (2, '9900000002');
INSERT INTO tb_dim_unidade_saude VALUES (1, '9900001'), (2, '9900002');
INSERT INTO tb_dim_cbo VALUES (1, '225142'), (2, '223208');
INSERT INTO tb_dim_tipo_ficha VALUES (1, '4'), (2, '5');
-- Surrogate keys intentionally differ from the semantic codes.
INSERT INTO tb_dim_tipo_atendimento VALUES (10, '1'), (20, '5'), (30, '-');
INSERT INTO tb_dim_profissional VALUES (1, '700000000000005');
INSERT INTO tb_fat_cidadao_pec VALUES (1, 1), (2, 2);
INSERT INTO tb_dim_tempo VALUES (20250831, '2025-08-31'), (20250930, '2025-09-30'), (20251031, '2025-10-31');
INSERT INTO tb_fat_atendimento_individual VALUES
  (20250831, 'fixture-a', 1, 10, 1, 1, 1, 1, 1, 1),
  (20250831, 'fixture-a', 1, 10, 1, 1, 1, 1, 1, 1),
  (20250831, 'fixture-b', 1, 20, 1, 1, 1, 1, 1, 2),
  (20250930, 'fixture-c', 1, 10, 1, 1, 1, 1, 1, 1),
  (20250930, 'fixture-d', 1, 30, 1, 1, 1, 1, 1, 2),
  (20251031, 'fixture-e', 1, 20, 1, 1, 1, 1, 1, 2);
INSERT INTO tb_dim_procedimento VALUES (1, '0414020138'), (2, '0307010074');
INSERT INTO tb_fat_atend_odonto_proced VALUES
  (20251031, 'fixture-f', 1, 1, 1, 2, 2, 2, 2, 1, 1),
  (20251031, 'fixture-g', 1, 2, 1, 2, 2, 2, 2, 1, 2);
INSERT INTO tb_fat_atividade_coletiva VALUES (20251031);

-- Positive M1 fixture, with two individual visits and one group participation.
ALTER TABLE tb_equipe ADD COLUMN co_seq_equipe int;
UPDATE tb_equipe SET co_seq_equipe = 3 WHERE nu_ine = '9900000003';
ALTER TABLE tb_fat_atendimento_individual ADD COLUMN co_dim_cbo_2 int,
  ADD COLUMN co_dim_profissional_2 int, ADD COLUMN co_dim_equipe_2 int, ADD COLUMN co_dim_unidade_saude_2 int;
ALTER TABLE tb_fat_atividade_coletiva ADD COLUMN co_seq_fat_atividade_coletiva int,
  ADD COLUMN nu_uuid_ficha text, ADD COLUMN co_dim_tipo_atividade int, ADD COLUMN co_dim_cbo int,
  ADD COLUMN co_dim_profissional int, ADD COLUMN co_dim_unidade_saude int, ADD COLUMN co_dim_equipe int;
CREATE TABLE tb_dim_tipo_atividade (co_seq_dim_tipo_atividade int PRIMARY KEY, nu_identificador text);
CREATE TABLE ta_lotacao (
  co_unico_lotacao text, co_equipe int, co_unidade_saude int, co_seq_talotacao int, co_prof int,
  dt_auditoria timestamp, dt_desativacao_lotacao timestamp, co_tipo_auditoria text
);
CREATE TABLE tb_prof (co_seq_prof int PRIMARY KEY, nu_cns text);
CREATE TABLE tb_fat_atvdd_coletiva_propart (
  co_dim_profssinal_participante int, co_dim_cbo_participante int, co_fat_atividade_coletiva int
);
CREATE TABLE tb_fat_atvdd_coletiva_part (co_fat_atividade_coletiva int, co_fat_cidadao_pec int);
CREATE TABLE ta_cidadao_vinculacao_equipe (
  co_cidadao int, nu_cnes text, nu_ine text, co_tipo_auditoria text,
  st_saida_cadastro_obito int, st_saida_cadastro_territorio int,
  dt_auditoria timestamp, dt_atualizacao_cadastro timestamptz, co_seq_tacidadaovinculacaoequp int
);
INSERT INTO tb_dim_equipe VALUES (3, '9900000003');
INSERT INTO tb_dim_cbo VALUES (3, '224140');
INSERT INTO tb_dim_tipo_atividade VALUES (1, '4');
INSERT INTO tb_fat_atendimento_individual (co_dim_tempo) VALUES (20250701);
INSERT INTO tb_fat_atendimento_individual (co_dim_tempo, nu_uuid_ficha, nu_atendimento,
  co_dim_equipe_1, co_dim_unidade_saude_1, co_dim_cbo_1, co_dim_tipo_ficha, co_dim_profissional_1, co_fat_cidadao_pec) VALUES
  (20251031, 'fixture-m1-a', 1, 3, 2, 3, 1, 1, 1),
  (20251031, 'fixture-m1-b', 1, 3, 2, 3, 1, 1, 1);
INSERT INTO tb_fat_atividade_coletiva (co_dim_tempo) VALUES (20250701);
INSERT INTO tb_fat_atividade_coletiva VALUES (20251031, 1, 'fixture-m1-c', 1, 3, 1, 2, 3);
INSERT INTO tb_fat_atvdd_coletiva_part VALUES (1, 2);
INSERT INTO ta_cidadao_vinculacao_equipe VALUES
  (1, '9900001', '9900000001', 'I', 0, 0, '2025-01-01', '2025-01-01T12:00:00Z', 1),
  (2, '9900001', '9900000001', 'I', 0, 0, '2025-01-01', '2025-01-01T12:00:00Z', 2);

-- B2: same-month completion, incomplete treatment and completion from the prior month.
CREATE TABLE tb_dim_tipo_consulta_odonto (co_seq_dim_tipo_cnsulta_odonto int PRIMARY KEY, nu_identificador text);
CREATE TABLE tb_fat_atendimento_odonto (
  co_seq_fat_atd_odnt int, co_dim_tempo int, nu_uuid_ficha text, nu_atendimento int,
  co_dim_equipe_1 int, co_dim_unidade_saude_1 int, co_dim_profissional_1 int, co_dim_cbo_1 int,
  co_dim_tipo_ficha int, co_fat_cidadao_pec int, dt_nascimento date,
  co_dim_tipo_consulta int, st_conduta_tratamento_concluid int
);
ALTER TABLE tb_fat_atend_odonto_proced ADD COLUMN co_fat_atd_odnt int;
INSERT INTO tb_dim_tempo VALUES (20241001, '2024-10-01');
INSERT INTO tb_fat_atendimento_odonto (co_dim_tempo) VALUES (20241001);
INSERT INTO tb_fat_atend_odonto_proced (co_dim_tempo) VALUES (20241001);
INSERT INTO tb_dim_tipo_consulta_odonto VALUES (1, '1'), (2, '2');
INSERT INTO tb_dim_procedimento VALUES (3, '0301010153');
UPDATE tb_cidadao SET nu_cns = '700000000000021' WHERE co_seq_cidadao = 3;
INSERT INTO tb_fat_cidadao_pec VALUES (3, 3);
INSERT INTO tb_fat_atendimento_odonto VALUES
  (1, 20250930, 'fixture-b2-first', 1, 2, 2, 1, 2, 2, 3, '2000-01-01', 1, 0),
  (2, 20251031, 'fixture-b2-same-day', 1, 2, 2, 1, 2, 2, 1, '2000-01-01', 1, 1),
  (3, 20251031, 'fixture-b2-pending', 1, 2, 2, 1, 2, 2, 2, '2000-01-01', 1, 0),
  (4, 20251031, 'fixture-b2-complete', 1, 2, 2, 1, 2, 2, 3, '2000-01-01', 2, 1),
  (5, 20251031, 'fixture-b2-complete', 1, 2, 2, 1, 2, 2, 3, '2000-01-01', 2, 1);
INSERT INTO tb_fat_atend_odonto_proced VALUES
  (20250930, 'fixture-b2-first', 1, 3, 1, 2, 2, 2, 2, 1, 3, 1),
  (20251031, 'fixture-b2-same-day', 1, 3, 1, 2, 2, 2, 2, 1, 1, 2),
  (20251031, 'fixture-b2-pending', 1, 3, 1, 2, 2, 2, 2, 1, 2, 3);

-- CVAT: recent complete dossier, old individual form, no form, and one transferred person.
ALTER TABLE ta_cidadao_vinculacao_equipe ADD COLUMN co_unico_cadastro_individual text,
  ADD COLUMN st_usar_cadastro_individual int;
UPDATE ta_cidadao_vinculacao_equipe SET st_usar_cadastro_individual = 1,
  co_unico_cadastro_individual = 'fixture-individual-' || co_cidadao;
INSERT INTO ta_cidadao_vinculacao_equipe VALUES
  (3, '9900001', '9900000001', 'I', 0, 0, '2025-08-31', '2025-08-31T12:00:00Z', 3, NULL, 0),
  (4, '9900001', '9900000001', 'I', 0, 0, '2025-08-31', '2025-08-31T12:00:00Z', 4, NULL, 0),
  (4, '9900002', '9900000002', 'U', 0, 0, '2025-10-31', '2025-10-31T12:00:00Z', 5, NULL, 0);
UPDATE tb_cidadao SET nu_cns = '700000000000048' WHERE co_seq_cidadao = 4;
CREATE TABLE ta_cidadao AS SELECT * FROM tb_cidadao WHERE co_seq_cidadao <= 4;
ALTER TABLE ta_cidadao ADD COLUMN co_tipo_auditoria text DEFAULT 'I', ADD COLUMN st_fora_area int DEFAULT 0,
  ADD COLUMN dt_auditoria timestamp DEFAULT '2025-01-01', ADD COLUMN co_seq_tacidadao int DEFAULT 1;
CREATE TABLE tb_fat_cad_individual (
  nu_uuid_ficha text, co_dim_tempo int, co_dim_tempo_validade int, co_dim_tipo_ficha int,
  co_fat_cidadao_pec int, co_dim_equipe int, co_dim_unidade_saude int, st_responsavel_familiar int,
  co_fat_cidadao_pec_responsvl int, st_recusa_cadastro int, nu_micro_area text, dt_nascimento date
);
CREATE TABLE tb_fat_cad_dom_familia (
  co_fat_cidadao_pec int, co_dim_tempo int, co_dim_tempo_validade int, co_fat_cad_domiciliar int,
  st_recusa_cadastro int, st_mudou int
);
CREATE TABLE tb_fat_cad_domiciliar (
  co_seq_fat_cad_domiciliar int, nu_uuid_ficha_origem text, nu_uuid_ficha text,
  co_dim_tempo int, co_dim_tempo_validade int, co_dim_tipo_ficha int, co_dim_tipo_imovel int,
  co_dim_equipe int, co_dim_unidade_saude int, st_recusa_cadastro int, nu_micro_area text
);
CREATE TABLE tb_dim_tipo_imovel (co_seq_dim_tipo_imovel int, nu_identificador text);
CREATE TABLE ta_vinculacao_equipes (
  co_seq_vinculacao_equipes int, co_equipe_principal int, co_equipe_vinculada int,
  co_tipo_auditoria text, dt_auditoria timestamp, co_seq_tavinculacaoequipes int
);
UPDATE tb_equipe SET co_seq_equipe = 1 WHERE nu_ine = '9900000001';
INSERT INTO tb_dim_tipo_ficha VALUES (3, '2'), (4, '3');
INSERT INTO tb_dim_tipo_imovel VALUES (1, '1');
INSERT INTO tb_fat_cad_individual VALUES
  ('fixture-individual-1', 20250701, 20991231, 3, 1, 1, 1, 1, NULL, 0, '01', '2000-01-01'),
  ('fixture-individual-2', 20220101, 20991231, 3, 2, 1, 1, 1, NULL, 0, '01', '2000-01-01');
INSERT INTO tb_fat_cad_dom_familia VALUES (1, 20250701, 20991231, 1, 0, 0);
INSERT INTO tb_fat_cad_domiciliar VALUES (1, NULL, 'fixture-domicile-1', 20250701, 20991231, 4, 1, 1, 1, 0, '01');

-- Empty contact sources supply the schema; existing individual facts provide the two eligible contacts.
ALTER TABLE tb_fat_atvdd_coletiva_part ADD COLUMN co_dim_tempo int, ADD COLUMN nu_uuid_ficha text,
  ADD COLUMN co_dim_tipo_ficha int, ADD COLUMN co_dim_profissional int, ADD COLUMN co_dim_cbo int,
  ADD COLUMN co_dim_equipe int, ADD COLUMN co_dim_unidade_saude int, ADD COLUMN nu_atendimento int;
CREATE TABLE tb_fat_marca_consumo_alimnt (LIKE tb_fat_atvdd_coletiva_part);
CREATE TABLE tb_fat_visita_domiciliar (LIKE tb_fat_atvdd_coletiva_part, co_dim_desfecho_visita int);
CREATE TABLE tb_dim_desfecho_visita (co_seq_dim_desfecho_visita int, nu_identificador text);
CREATE TABLE tb_fat_vacinacao (LIKE tb_fat_atvdd_coletiva_part);
CREATE TABLE tb_fat_proced_atend (LIKE tb_fat_atvdd_coletiva_part);

-- Restore the ACS views with actual visit rows, including one cell below the map threshold.
ALTER TABLE tb_dim_profissional ADD COLUMN st_registro_valido int DEFAULT 1, ADD COLUMN no_profissional text;
ALTER TABLE ta_lotacao ADD COLUMN co_cbo int;
ALTER TABLE tb_prof ADD COLUMN no_social_profissional text, ADD COLUMN no_civil_profissional text;
CREATE TABLE tb_cbo (co_cbo int, co_cbo_2002 text);
ALTER TABLE tb_fat_visita_domiciliar ADD COLUMN co_seq_fat_visita_domiciliar int,
  ADD COLUMN nu_micro_area text, ADD COLUMN nu_latitude double precision, ADD COLUMN nu_longitude double precision,
  ADD COLUMN st_mot_vis_cad_att int, ADD COLUMN st_mot_vis_visita_periodica int,
  ADD COLUMN st_mot_vis_busca_ativa int, ADD COLUMN st_mot_vis_acompanhamento int,
  ADD COLUMN st_mot_vis_egresso_internacao int, ADD COLUMN st_mot_vis_ctrl_ambnte_vetor int,
  ADD COLUMN st_mot_vis_convte_atvidd_cltva int, ADD COLUMN st_mot_vis_orintacao_prevncao int,
  ADD COLUMN st_mot_vis_outros int;
ALTER TABLE tb_fat_visita_domiciliar ADD COLUMN co_dim_turno int DEFAULT 41;
ALTER TABLE tb_cidadao ADD COLUMN no_responsavel text, ADD COLUMN nu_cpf_responsavel text, ADD COLUMN nu_cns_responsavel text;
UPDATE tb_cidadao SET no_responsavel='Responsável sintético' WHERE co_seq_cidadao IN (1,7);
INSERT INTO tb_dim_cbo VALUES (4, '515105');
INSERT INTO tb_dim_profissional (co_seq_dim_profissional, nu_cns, no_profissional) VALUES (2, '700000000000048', 'ACS sintético');
INSERT INTO tb_dim_desfecho_visita VALUES (1, '1'), (2, '2'), (3, '3');
INSERT INTO tb_fat_cidadao_pec VALUES (4, 4), (5, 5), (6, 6), (7, 7);
INSERT INTO tb_fat_visita_domiciliar (co_seq_fat_visita_domiciliar, co_dim_tempo, co_dim_profissional,
  co_dim_cbo, co_dim_equipe, co_dim_unidade_saude, co_fat_cidadao_pec, co_dim_desfecho_visita,
  co_dim_tipo_ficha, nu_micro_area, nu_latitude, nu_longitude, st_mot_vis_acompanhamento)
  SELECT i, 20251031, 2, 4, 1, 1, i, CASE WHEN i = 7 THEN 3 ELSE 1 END,
    1, CASE WHEN i = 7 THEN '02' ELSE '01' END, CASE WHEN i = 7 THEN -10.052 ELSE -10.002 END, -40.002, 1
  FROM generate_series(1, 7) i;
INSERT INTO tb_fat_visita_domiciliar (co_seq_fat_visita_domiciliar, co_dim_tempo, co_dim_profissional,
  co_dim_cbo, co_dim_equipe, co_dim_unidade_saude, co_fat_cidadao_pec, co_dim_desfecho_visita, nu_micro_area)
  VALUES (8, 20250901, 2, 4, 1, 1, 1, 1, '01');

CREATE ROLE sus_analytics_web_anton254 LOGIN NOINHERIT PASSWORD :'fixture_password';
ALTER ROLE sus_analytics_web_anton254 IN DATABASE esus SET default_transaction_read_only = on;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sus_analytics_web_anton254;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sus_analytics_web_anton254;

ALTER TABLE tb_dim_tipo_imovel ADD COLUMN ds_tipo_imovel text;
UPDATE tb_dim_tipo_imovel SET ds_tipo_imovel='Domicílio' WHERE nu_identificador='1';

-- Identity and permissions fixture. These identities exist only in the synthetic database.
CREATE TABLE tb_usuario (co_seq_usuario bigint PRIMARY KEY, st_bloqueado int, st_bloqueado_unificando_bases int);
ALTER TABLE tb_prof ADD COLUMN nu_cpf text, ADD COLUMN co_usuario bigint;
ALTER TABLE tb_cbo ADD COLUMN no_cbo text;
CREATE TABLE tb_ator_papel (co_seq_ator_papel bigint PRIMARY KEY, co_prof bigint, st_ativo int, no_tipo_ator_papel text);
CREATE TABLE tb_lotacao (co_ator_papel bigint, co_prof bigint, co_cbo bigint, co_unidade_saude bigint, co_equipe bigint, dt_desativacao_lotacao timestamp);
CREATE TABLE tb_perfil (co_seq_perfil bigint PRIMARY KEY, no_perfil text, st_ativo int);
CREATE TABLE rl_ator_papel_perfil (co_ator_papel bigint, co_perfil bigint);
CREATE TABLE tb_perfil_recurso (co_perfil bigint, no_recurso text);
INSERT INTO tb_usuario VALUES (101,0,NULL),(102,0,NULL),(103,1,NULL),(104,0,NULL);
INSERT INTO tb_prof (co_seq_prof,nu_cpf,co_usuario,no_civil_profissional) VALUES
  (101,'52998224725',101,'Dentista sintético'),(102,'11144477735',102,'Profissional sem lotação'),(103,'12345678909',103,'Profissional bloqueado'),(104,'16899535009',104,'Solicitante sintética');
INSERT INTO tb_cbo (co_cbo,co_cbo_2002,no_cbo) VALUES (101,'223293','Cirurgião-dentista');
INSERT INTO tb_ator_papel VALUES (101,101,1,'LOTACAO'),(103,103,1,'LOTACAO'),(104,104,1,'LOTACAO');
INSERT INTO tb_lotacao VALUES (101,101,101,1,1,NULL),(103,103,101,1,1,NULL),(104,104,101,1,1,NULL);
INSERT INTO tb_perfil VALUES (101,'Cirurgião-dentista',1);
INSERT INTO rl_ator_papel_perfil VALUES (101,101),(103,101),(104,101);
INSERT INTO tb_perfil_recurso VALUES
  (101,'Relatórios'),(101,'Relatórios/Produção/Visita domiciliar'),
  (101,'Acompanhamentos/Cidadãos vinculados'),(101,'Visualizar prontuário'),
  (101,'Gestão de cadastros/Visualizar cadastro individual');
-- Aprovação pela enfermeira da unidade: enfermeira (CBO 2235*) e solicitantes na mesma unidade e em outra.
INSERT INTO tb_usuario VALUES (105,0,NULL),(106,0,NULL),(107,0,NULL),(108,0,NULL);
INSERT INTO tb_prof (co_seq_prof,nu_cpf,co_usuario,no_civil_profissional) VALUES
  (105,'73165824991',105,'Enfermeira sintética'),(106,'48209137514',106,'Dentista sintético A'),(107,'61520493851',107,'Dentista sintético B'),(108,'53802714644',108,'Dentista sintético AB');
INSERT INTO tb_cbo (co_cbo,co_cbo_2002,no_cbo) VALUES (102,'223565','Enfermeiro da estratégia de saúde da família');
INSERT INTO tb_ator_papel VALUES (105,105,1,'LOTACAO'),(106,106,1,'LOTACAO'),(107,107,1,'LOTACAO'),(108,108,1,'LOTACAO'),(109,108,1,'LOTACAO');
INSERT INTO tb_lotacao VALUES (105,105,102,1,1,NULL),(106,106,101,1,1,NULL),(107,107,101,2,2,NULL),(108,108,101,1,1,NULL),(109,108,101,2,2,NULL);
INSERT INTO tb_perfil VALUES (102,'Enfermeiro',1);
INSERT INTO rl_ator_papel_perfil VALUES (105,102),(106,101),(107,101),(108,101),(109,101);
INSERT INTO tb_perfil_recurso VALUES (102,'Relatórios'),(102,'Acompanhamentos/Cidadãos vinculados');
GRANT SELECT ON tb_usuario,tb_prof,tb_cbo,tb_ator_papel,tb_lotacao,tb_perfil,rl_ator_papel_perfil,tb_perfil_recurso TO sus_analytics_web_anton254;

-- Atualidade: fichas recebidas depois do último processamento do PEC (processamento atrasado).
CREATE TABLE tb_relatorio_processamento (co_seq_relatorio_processamento bigint PRIMARY KEY, dt_processamento timestamp);
INSERT INTO tb_relatorio_processamento VALUES (1, '2025-10-31 01:00'), (2, '2025-09-30 01:00');
CREATE TABLE tb_cds_ficha_visita_domiciliar (co_seq_cds_ficha_visita_dom bigint PRIMARY KEY, dt_ficha timestamp);
INSERT INTO tb_cds_ficha_visita_domiciliar VALUES (1, '2025-11-20 09:00'), (2, '2025-10-02 10:00');
-- Rodadas noturnas: a mais recente parou numa etapa; a última completa é anterior.
CREATE TABLE tb_dado_rel_processamento (co_seq_dado_rel_processamento bigint PRIMARY KEY, dt_processamento_inicio timestamptz, dt_processamento_conclusao timestamptz, no_etapa_interrompida text);
INSERT INTO tb_dado_rel_processamento VALUES
  (1, '2025-10-30 00:02-03', '2025-10-30 00:21-03', NULL),
  (2, '2025-11-21 00:02-03', NULL, 'Carga dos cadastros');
GRANT SELECT ON tb_relatorio_processamento, tb_cds_ficha_visita_domiciliar, tb_dado_rel_processamento TO sus_analytics_web_anton254;

-- Nominal workspace scenarios keep older regression cases in their original scope.
ALTER TABLE tb_cidadao ADD COLUMN no_mae text, ADD COLUMN nu_micro_area text DEFAULT '01',
  ADD COLUMN st_fora_area int DEFAULT 0;
ALTER TABLE tb_cidadao_vinculacao_equipe ADD COLUMN co_unico_cadastro_individual text;
UPDATE tb_cidadao_vinculacao_equipe SET co_unico_cadastro_individual='fixture-individual-' || co_cidadao
  WHERE co_cidadao IN (1,2);
CREATE TABLE tb_cidadao_grupo (co_cidadao bigint, co_cidadao_master bigint);
INSERT INTO tb_cidadao (co_seq_cidadao,no_cidadao,st_ativo,st_ativo_para_exibicao,st_faleceu)
  VALUES (54,'Cadastro desativado sintético',0,0,0);
INSERT INTO tb_cidadao_grupo VALUES (54,1),(1,1);
INSERT INTO tb_fat_cidadao_pec VALUES (54,54),(11,11);
UPDATE tb_cidadao SET no_mae='=1+1' WHERE co_seq_cidadao=11;
UPDATE tb_cidadao SET nu_micro_area='02', no_mae='Mãe sintética' WHERE co_seq_cidadao=7;
UPDATE tb_cidadao SET no_cidadao='Registro sintético 21' WHERE co_seq_cidadao=22;
INSERT INTO tb_fat_visita_domiciliar (co_seq_fat_visita_domiciliar,co_dim_tempo,co_dim_profissional,
  co_dim_cbo,co_dim_equipe,co_dim_unidade_saude,co_fat_cidadao_pec,co_dim_desfecho_visita,nu_micro_area,
  co_dim_tipo_ficha,nu_uuid_ficha)
  VALUES (9,20250901,2,4,1,1,54,2,'03',8,'fixture-merged'),
    (10,20250901,2,4,1,1,1,3,'02',8,'fixture-same-day'),
    (11,20250901,2,4,1,1,1,1,'01',8,'fixture-second-completed');
ALTER TABLE tb_fat_cad_individual ADD COLUMN co_seq_fat_cad_individual bigserial, ADD COLUMN co_dim_profissional int,
  ADD COLUMN no_nome text, ADD COLUMN no_nome_mae text, ADD COLUMN st_desconhece_mae int,
  ADD COLUMN nu_cpf_cidadao text, ADD COLUMN nu_cns text, ADD COLUMN st_beneficio_bolsa_familia int,
  ADD COLUMN st_beneficio_prest_continuada int, ADD COLUMN st_gestante int,
  ADD COLUMN st_hipertensao_arterial int, ADD COLUMN st_diabete int;
UPDATE tb_fat_cad_individual SET co_dim_profissional=2,no_nome='Registro sintético',st_desconhece_mae=1,
  nu_cns='700000000000005',st_beneficio_bolsa_familia=1 WHERE co_fat_cidadao_pec=1;
ALTER TABLE tb_fat_atendimento_individual ADD COLUMN co_seq_fat_atd_ind bigserial;
ALTER TABLE tb_fat_atvdd_coletiva_part ADD COLUMN co_seq_fat_atvdd_cltv_part bigserial;
ALTER TABLE tb_fat_marca_consumo_alimnt ADD COLUMN co_seq_fat_marca_con_almnt bigserial;
ALTER TABLE tb_fat_proced_atend ADD COLUMN co_seq_fat_proced_atend bigserial;
ALTER TABLE tb_fat_vacinacao ADD COLUMN co_seq_fat_vacinacao bigserial;
ALTER TABLE tb_dim_tipo_ficha ADD COLUMN ds_tipo_ficha text;
ALTER TABLE tb_dim_cbo ADD COLUMN no_cbo text;
INSERT INTO tb_dim_tipo_ficha VALUES (7,'7','Procedimento'),(8,'8','Visita domiciliar e territorial'),(14,'14','Vacinação');
INSERT INTO tb_fat_proced_atend (co_fat_cidadao_pec,co_dim_tempo,nu_uuid_ficha,nu_atendimento,
  co_dim_tipo_ficha,co_dim_profissional,co_dim_cbo,co_dim_equipe,co_dim_unidade_saude)
  VALUES (11,20250501,'fixture-contact-shared',1,7,1,1,1,1),(11,20250501,'fixture-contact-shared',1,7,1,1,1,1),
    (11,20250502,'fixture-contact-procedure',1,7,1,1,1,1);
INSERT INTO tb_fat_vacinacao (co_fat_cidadao_pec,co_dim_tempo,nu_uuid_ficha,nu_atendimento,
  co_dim_tipo_ficha,co_dim_profissional,co_dim_cbo,co_dim_equipe,co_dim_unidade_saude)
  VALUES (11,20250501,'fixture-contact-shared',1,14,1,1,1,1);
GRANT SELECT ON tb_cidadao_grupo TO sus_analytics_web_anton254;

-- Páginas de consulta do Feedback. Catálogos, fichas e identificadores são sintéticos.
ALTER TABLE tb_unidade_saude ADD COLUMN co_localidade_endereco int DEFAULT 1, ADD COLUMN tp_unidade_saude int DEFAULT 1;
ALTER TABLE tb_tipo_equipe ADD COLUMN no_tipo_equipe text;
UPDATE tb_tipo_equipe SET no_tipo_equipe='Equipe de Saúde da Família' WHERE nu_ms='70';
CREATE TABLE tb_tipo_unidade_saude (co_seq_tipo_unidade_saude int PRIMARY KEY,no_tipo_unidade_saude text);
INSERT INTO tb_tipo_unidade_saude VALUES (1,'Unidade Básica de Saúde');
ALTER TABLE tb_fat_atendimento_individual ADD COLUMN co_dim_turno int DEFAULT 41;
ALTER TABLE tb_fat_atendimento_odonto ADD COLUMN co_dim_turno int DEFAULT 42;
ALTER TABLE tb_fat_proced_atend ADD COLUMN co_dim_turno int DEFAULT 43;
ALTER TABLE tb_fat_vacinacao ADD COLUMN co_dim_turno int;
ALTER TABLE tb_fat_visita_domiciliar ADD COLUMN co_dim_municipio int DEFAULT 1;
ALTER TABLE tb_dim_procedimento ADD COLUMN ds_proced text;
UPDATE tb_dim_procedimento SET ds_proced='Procedimento sintético' WHERE co_seq_dim_procedimento=1;
CREATE TABLE tb_dim_municipio (co_seq_dim_municipio int PRIMARY KEY,no_municipio text);
INSERT INTO tb_dim_municipio VALUES (1,'Município sintético');
CREATE TABLE tb_fat_proced_atend_proced (
  co_dim_tempo int,co_dim_unidade_saude int,co_dim_equipe int,co_dim_cbo int,co_dim_procedimento int
);
INSERT INTO tb_fat_proced_atend_proced VALUES (20251031,1,1,1,1);
CREATE TABLE tb_prontuario (co_seq_prontuario bigint PRIMARY KEY,co_cidadao bigint);
INSERT INTO tb_prontuario VALUES (1,1),(2,2),(53,53);
CREATE TABLE tb_situacao_agendado (co_situacao_agendado int PRIMARY KEY,no_identificador text,no_situacao_agendado text);
INSERT INTO tb_situacao_agendado VALUES (1,'AGENDADO','AGENDADO'),(2,'EXCLUIDO','EXCLUÍDO'),(3,'NAO_COMPARECEU','NÃO COMPARECEU');
CREATE TABLE tb_agendado (co_seq_agendado bigint PRIMARY KEY,dt_agendado timestamp,hr_inicial_agendado timestamp,st_agendado int,
  co_lotacao_agendada bigint,co_prontuario bigint);
INSERT INTO tb_agendado VALUES
  (1,'2025-10-12','2025-10-12 09:45',1,101,1),
  (2,'2025-10-13','2025-10-13 11:30',2,101,1),
  (3,'2025-10-14','2025-10-14 12:00',3,101,2),
  (4,'2025-10-15','2025-10-15 10:00',1,101,53);
CREATE TABLE tb_atend (co_seq_atend bigint PRIMARY KEY,dt_inicio timestamp,dt_fim timestamp,co_equipe int,co_unidade_saude int,co_prontuario bigint);
INSERT INTO tb_atend VALUES
  (1,'2025-10-12 10:30','2025-10-12 10:48',1,1,1),(2,'2025-10-20 09:00','2025-10-20 09:10',1,1,1),
  (3,'2025-10-30 09:00',NULL,1,1,1),(4,'2025-10-22 08:00','2025-10-22 08:30',1,1,53);
CREATE TABLE tb_inep (co_inep int PRIMARY KEY,ds_inep text,co_localidade int,no_estabelecimento text);
INSERT INTO tb_inep VALUES (1,'99990001',1,'Escola sintética'),(2,'99990002',2,'Escola de outro município');
CREATE TABLE tb_atividade_coletiva (co_seq_atividade_coletiva int PRIMARY KEY,co_lotacao_responsavel bigint,
  dt_atividade_coletiva date,co_inep int,st_pse_educacao int,st_pse_saude int);
INSERT INTO tb_atividade_coletiva VALUES (1,101,'2025-10-03',1,1,0),(2,101,'2025-10-03',1,0,0);
CREATE TABLE tb_tema_saude (co_tema_saude int PRIMARY KEY,no_identificador text);
CREATE TABLE tb_pratica_saude (co_pratica_saude int PRIMARY KEY,no_identificador text);
CREATE TABLE rl_ativ_col_tema_saude (co_atividade_coletiva int,co_tema_saude int);
CREATE TABLE rl_ativ_col_pratica_saude (co_atividade_coletiva int,co_pratica_saude int);
INSERT INTO tb_tema_saude VALUES (1,'ALIMENTACAO_SAUDAVEL'),(2,'SAUDE_MENTAL');
INSERT INTO tb_pratica_saude VALUES (1,'VERIFICACAO_DA_SITUACAO_VACINAL');
INSERT INTO rl_ativ_col_tema_saude VALUES (1,1),(1,1),(1,2),(2,1);
INSERT INTO rl_ativ_col_pratica_saude VALUES (1,1);
ALTER TABLE tb_fat_cad_individual ADD COLUMN st_doenca_respira_asma int, ADD COLUMN st_acamado int, ADD COLUMN st_domiciliado int,
  ADD COLUMN st_alimentos_acab_sem_dinheiro int, ADD COLUMN st_comeu_que_tinha_dnheir_acab int;
UPDATE tb_fat_cad_individual SET st_diabete=1,st_alimentos_acab_sem_dinheiro=1,st_comeu_que_tinha_dnheir_acab=1 WHERE co_fat_cidadao_pec=1;
GRANT SELECT ON tb_tipo_unidade_saude,tb_dim_municipio,tb_fat_proced_atend_proced,tb_prontuario,tb_situacao_agendado,
  tb_agendado,tb_atend,tb_inep,tb_atividade_coletiva,tb_tema_saude,tb_pratica_saude,rl_ativ_col_tema_saude,rl_ativ_col_pratica_saude
  TO sus_analytics_web_anton254;
ALTER TABLE tb_atend ADD COLUMN st_atend int;
UPDATE tb_atend SET st_atend=4,dt_fim=NULL WHERE co_seq_atend IN(1,2,4);
UPDATE tb_atend SET st_atend=3 WHERE co_seq_atend=3;
CREATE TABLE tb_status_atend (co_status_atend int PRIMARY KEY,no_identificador text);
INSERT INTO tb_status_atend VALUES (4,'ATENDIMENTO_REALIZADO'),(3,'EM_ATENDIMENTO');
CREATE TABLE tb_tipo_risco (co_tipo_risco int PRIMARY KEY,no_risco text,no_grupo_tipo_risco text);
INSERT INTO tb_tipo_risco VALUES (4,'Risco cardiovascular moderado','CARDIOVASCULAR');
CREATE TABLE tb_risco (co_seq_risco bigint PRIMARY KEY,co_prontuario bigint,co_tipo_risco int,co_ultima_evolucao bigint);
CREATE TABLE tb_risco_evolucao (co_seq_risco_evolucao bigint PRIMARY KEY,co_atend_prof bigint,st_ativo int);
CREATE TABLE tb_atend_prof (co_seq_atend_prof bigint PRIMARY KEY,co_atend bigint,st_cancelado int);
INSERT INTO tb_atend_prof VALUES (1,2,0);
INSERT INTO tb_risco_evolucao VALUES (1,1,1);
INSERT INTO tb_risco VALUES (1,1,4,1);
ALTER TABLE tb_fat_visita_domiciliar ADD COLUMN st_ctrl_amb_vet_acao_educativa int, ADD COLUMN st_ctrl_amb_vet_imovel_foco int,
  ADD COLUMN st_ctrl_amb_vet_acao_mecanica int, ADD COLUMN st_ctrl_amb_vet_tratamnt_focal int;
UPDATE tb_fat_visita_domiciliar SET st_ctrl_amb_vet_acao_educativa=1 WHERE co_seq_fat_visita_domiciliar IN (1,7);
GRANT SELECT ON tb_status_atend,tb_tipo_risco,tb_risco,tb_risco_evolucao,tb_atend_prof TO sus_analytics_web_anton254;
ALTER TABLE tb_fat_cad_domiciliar ADD COLUMN nu_latitude double precision, ADD COLUMN nu_longitude double precision;
UPDATE tb_fat_cad_domiciliar SET nu_latitude=-12.4,nu_longitude=-40.3 WHERE co_seq_fat_cad_domiciliar=1;
CREATE TABLE tb_cds_tipo_origem (co_cds_tipo_origem int PRIMARY KEY,no_cds_tipo_origem text);
INSERT INTO tb_cds_tipo_origem VALUES (2,'Aplicativo sintético');
CREATE TABLE tb_sessao_sincronizacao (co_origem int,dt_inicio timestamp,dt_fim timestamp,dt_ultima_sincronizacao timestamp);
INSERT INTO tb_sessao_sincronizacao VALUES (2,current_date-1,current_date-1,current_date-1);
GRANT SELECT ON tb_cds_tipo_origem,tb_sessao_sincronizacao TO sus_analytics_web_anton254;

CREATE TABLE tb_tipo_servico (co_seq_tipo_servico int PRIMARY KEY,no_tipo_servico text);
CREATE TABLE rl_unidade_saude_tipo_servico (tp_servico int REFERENCES tb_tipo_servico,co_ator_papel int REFERENCES tb_unidade_saude);
INSERT INTO tb_tipo_servico VALUES (1,'Vacinação sintética'),(2,'Serviço de outra unidade');
INSERT INTO rl_unidade_saude_tipo_servico VALUES (1,1),(2,2);
CREATE TABLE tb_dim_imunobiologico (
  co_seq_dim_imunobiologico int PRIMARY KEY,nu_identificador text,sg_imunobiologico text,no_imunobiologico text,st_registro_valido int
);
CREATE TABLE tb_dim_dose_imunobiologico (co_seq_dim_dose_imunobiologico int PRIMARY KEY,no_dose_imunobiologico text);
CREATE TABLE tb_fat_vacinacao_vacina (
  co_seq_fat_vacinacao_vacina bigint PRIMARY KEY,co_fat_vacinacao bigint,co_dim_unidade_saude int,co_dim_equipe int,
  co_dim_profissional int,co_dim_imunobiologico int,co_dim_dose_imunobiologico int,co_dim_tempo_vacina_aplicada int,
  st_registro_anterior int,st_aplicado_exterior int
);
INSERT INTO tb_dim_imunobiologico VALUES
  (1,'33','INF3','Vacina influenza trivalente',1),(2,'77','INF4','Vacina influenza tetravalente',1);
INSERT INTO tb_dim_dose_imunobiologico VALUES (1,'Dose única');
INSERT INTO tb_fat_vacinacao_vacina
  SELECT 1,co_seq_fat_vacinacao,1,1,1,1,1,20251015,0,0
  FROM tb_fat_vacinacao WHERE nu_uuid_ficha='fixture-contact-shared' LIMIT 1;
INSERT INTO tb_fat_vacinacao_vacina
  SELECT 2,co_fat_vacinacao,1,1,1,2,1,20251016,1,0 FROM tb_fat_vacinacao_vacina WHERE co_seq_fat_vacinacao_vacina=1;
INSERT INTO tb_fat_vacinacao_vacina
  SELECT 3,co_fat_vacinacao,2,2,1,1,1,20251025,0,0 FROM tb_fat_vacinacao_vacina WHERE co_seq_fat_vacinacao_vacina=1;
GRANT SELECT ON tb_tipo_servico,rl_unidade_saude_tipo_servico,tb_dim_imunobiologico,tb_dim_dose_imunobiologico,
  tb_fat_vacinacao_vacina TO sus_analytics_web_anton254;

ALTER TABLE tb_cidadao ADD COLUMN nu_nis_pis_pasep text, ADD COLUMN no_sexo text;
UPDATE tb_cidadao SET no_sexo='FEMININO' WHERE co_seq_cidadao=1;
ALTER TABLE tb_fat_atendimento_individual ADD COLUMN nu_peso double precision, ADD COLUMN nu_altura double precision;
UPDATE tb_fat_atendimento_individual SET nu_peso=68.2,nu_altura=165 WHERE nu_uuid_ficha='fixture-c';
UPDATE tb_fat_cad_individual SET st_gestante=1 WHERE co_fat_cidadao_pec=1;
CREATE TABLE tb_importacao_bolsa_familia (
  co_seq_importaca_bolsa_familia int PRIMARY KEY,co_localidade int,ds_vigencia text,st_importacao text
);
CREATE TABLE tb_cidadao_bolsa_familia (
  co_importacao_bolsa_familia int REFERENCES tb_importacao_bolsa_familia,ds_vigencia text,tp_documento text,nu_documento text
);
INSERT INTO tb_importacao_bolsa_familia VALUES
  (1,1,'202502','FINALIZADO'),(2,2,'202502','FINALIZADO'),(3,1,'202502','ERRO');
INSERT INTO tb_cidadao_bolsa_familia
  SELECT 1,'202502','CNS',nu_cns FROM tb_cidadao WHERE co_seq_cidadao=1
  UNION ALL SELECT 2,'202502','CNS',nu_cns FROM tb_cidadao WHERE co_seq_cidadao=2
  UNION ALL SELECT 3,'202502','CNS',nu_cns FROM tb_cidadao WHERE co_seq_cidadao=3;
GRANT SELECT ON tb_importacao_bolsa_familia,tb_cidadao_bolsa_familia TO sus_analytics_web_anton254;

-- Pronto atendimento sintético sem lotação da APS. Mantém os dois protocolos distintos.
ALTER TABLE tb_tipo_unidade_saude ADD COLUMN co_tipo_unidade_cnes int;
UPDATE tb_tipo_unidade_saude SET co_tipo_unidade_cnes=2 WHERE co_seq_tipo_unidade_saude=1;
INSERT INTO tb_tipo_unidade_saude VALUES (2,'Pronto atendimento',73);
INSERT INTO tb_unidade_saude (co_seq_unidade_saude,nu_cnes,no_unidade_saude,st_ativo,tp_unidade_saude)
  VALUES (3,'9900003','Pronto atendimento sintético',1,2),(4,'9900004','Pronto atendimento inativo',0,2);
ALTER TABLE tb_atend ADD COLUMN co_classificacao_risco int, ADD COLUMN st_registro_tardio int;
ALTER TABLE tb_atend_prof ADD COLUMN tp_atend_prof int, ADD COLUMN dt_inicio timestamp;
CREATE TABLE tb_classificacao_risco (co_classificacao_risco int PRIMARY KEY,no_identificador text,no_classificacao_risco text);
INSERT INTO tb_classificacao_risco VALUES (0,'NAO_CLASSIFICADO','NÃO CLASSIFICADO'),
  (3,'UPA_URGENTE','URGENTE'),(8,'PEC_ALTA','ALTA'),(9,'PEC_NAO_AGUDA',NULL);
CREATE TABLE tb_tipo_atend_prof (co_tipo_atend_prof int PRIMARY KEY,no_tipo_atend_prof text);
INSERT INTO tb_tipo_atend_prof VALUES (1,'CONSULTA'),(2,'ESCUTA INICIAL');
INSERT INTO tb_atend (co_seq_atend,dt_inicio,co_unidade_saude,co_classificacao_risco,st_registro_tardio)
  VALUES (120,'2025-10-12 09:00',3,8,0),(121,'2025-10-12 10:00',3,3,0),
    (122,'2025-10-12 11:00',3,0,1),(123,'2025-09-12 09:00',3,9,0),
    (124,'2025-10-12 09:00',4,8,0);
INSERT INTO tb_atend_prof (co_seq_atend_prof,co_atend,st_cancelado,tp_atend_prof,dt_inicio)
  VALUES (120,120,0,2,'2025-10-12 09:05'),(121,120,1,1,'2025-10-12 09:10'),
    (122,120,0,1,'2025-10-12 09:20'),(123,120,0,1,'2025-10-12 09:40'),
    (124,121,0,1,'2025-10-12 09:50'),(125,122,0,1,'2025-10-12 11:15');
GRANT SELECT ON tb_classificacao_risco,tb_tipo_atend_prof TO sus_analytics_web_anton254;

-- CEO sintético: centro de especialidade com cirurgião-dentista lotado, produção odontológica e de procedimentos.
INSERT INTO tb_tipo_unidade_saude VALUES (3,'Clínica/Centro de especialidade',36);
INSERT INTO tb_unidade_saude (co_seq_unidade_saude,nu_cnes,no_unidade_saude,st_ativo,tp_unidade_saude)
  VALUES (5,'9900005','CEO sintético',1,3),(6,'9900006','Policlínica sintética sem dentista',1,3);
INSERT INTO tb_cbo (co_cbo,co_cbo_2002,no_cbo) VALUES (120,'223208','Cirurgião-dentista clínico geral');
INSERT INTO tb_lotacao (co_ator_papel,co_prof,co_cbo,co_unidade_saude,co_equipe) VALUES (120,120,120,5,NULL);
INSERT INTO tb_dim_unidade_saude VALUES (5,'9900005');
INSERT INTO tb_dim_profissional (co_seq_dim_profissional,nu_cns,no_profissional) VALUES (50,'700000000000056','Dentista CEO sintético');
INSERT INTO tb_dim_procedimento (co_seq_dim_procedimento,co_proced,ds_proced) VALUES
  (101,'0307010040','RESTAURAÇÃO DE DENTE PERMANENTE POSTERIOR'),(102,'0414020138','EXODONTIA DE DENTE PERMANENTE'),
  (103,'0307030059','RASPAGEM ALISAMENTO E POLIMENTO SUPRAGENGIVAIS (POR SEXTANTE)'),
  (104,'0414020278','REMOÇÃO DE DENTE RETIDO (INCLUSO / IMPACTADO)'),(105,'0307030032','RASPAGEM CORONO-RADICULAR (POR SEXTANTE)');
ALTER TABLE tb_fat_atendimento_odonto ADD COLUMN st_paciente_necessidades_espec int DEFAULT 0;
ALTER TABLE tb_fat_proced_atend_proced ADD COLUMN co_dim_profissional int;
INSERT INTO tb_fat_atendimento_odonto (co_seq_fat_atd_odnt,co_dim_tempo,nu_uuid_ficha,nu_atendimento,co_dim_unidade_saude_1,
  co_dim_profissional_1,co_dim_cbo_1,co_dim_tipo_ficha,st_paciente_necessidades_espec)
  VALUES (101,20251015,'fixture-ceo-pne',1,5,50,2,2,1),(102,20251016,'fixture-ceo-geral',1,5,50,2,2,0),
    (103,20250930,'fixture-ceo-anterior',1,5,50,2,2,1);
INSERT INTO tb_fat_atend_odonto_proced (co_dim_tempo,nu_uuid_ficha,nu_atendimento,co_dim_procedimento,qt_procedimentos,
  co_dim_unidade_saude_1,co_dim_cbo_1,co_dim_tipo_ficha,co_dim_profissional_1,co_fat_atd_odnt) VALUES
  (20251015,'fixture-ceo-pne',1,101,3,5,2,2,50,101),(20251015,'fixture-ceo-pne',1,102,2,5,2,2,50,101),
  (20251016,'fixture-ceo-geral',1,102,4,5,2,2,50,102),(20251016,'fixture-ceo-geral',1,103,5,5,2,2,50,102),
  (20251016,'fixture-ceo-geral',1,104,1,5,2,2,50,102),(20251016,'fixture-ceo-geral',1,101,0,5,2,2,50,102),
  (20250930,'fixture-ceo-anterior',1,104,7,5,2,2,50,103);
INSERT INTO tb_fat_proced_atend_proced (co_dim_tempo,co_dim_unidade_saude,co_dim_equipe,co_dim_cbo,co_dim_procedimento,co_dim_profissional)
  VALUES (20251020,5,NULL,2,105,50),(20251031,5,NULL,2,105,50);

-- Faixa etária na produção: o fato do atendimento individual guarda a data de nascimento (crianças de 5 anos aqui).
ALTER TABLE tb_fat_atendimento_individual ADD COLUMN dt_nascimento date;
UPDATE tb_fat_atendimento_individual SET dt_nascimento = to_date(co_dim_tempo::text, 'YYYYMMDD') - interval '5 years';

-- ============================================================================
-- C2-C7 (Normativo Saúde Brasil 360): Schema mínimo PG 9.6 + Massa determinística
-- Unidade dedicada 9900007 (eSF 70: 9900000005, eAP 76: 9900000006)
-- Invariantes preservados: directory.month='2025-10', 9900001 roster=51/CVAT=3,
-- acs/timeline(2025-10)=7, freshness.stale=true.
-- ============================================================================

-- 1. Colunas ausentes em 12 tabelas existentes
ALTER TABLE tb_fat_cidadao_pec
  ADD COLUMN st_deletar int DEFAULT 0,
  ADD COLUMN co_dim_tempo_nascimento bigint,
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text;

ALTER TABLE ta_cidadao
  ADD COLUMN no_sexo text,
  ADD COLUMN tp_identidade_genero text,
  ADD COLUMN st_infrm_identidade_genero int DEFAULT 0;

ALTER TABLE tb_fat_atendimento_individual
  ADD COLUMN co_dim_tp_particip_cidadao bigint,
  ADD COLUMN nu_pressao_sistolica numeric,
  ADD COLUMN nu_pressao_diastolica numeric,
  ADD COLUMN ds_filtro_ciaps text,
  ADD COLUMN ds_filtro_cids text,
  ADD COLUMN ds_filtro_proced_avaliados text,
  ADD COLUMN ds_filtro_proced_solicitados text,
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text,
  ADD COLUMN co_dim_tempo_dum bigint,
  ADD COLUMN nu_idade_gestacional_semanas int;

ALTER TABLE tb_fat_proced_atend
  ADD COLUMN nu_peso double precision,
  ADD COLUMN nu_altura double precision,
  ADD COLUMN nu_pressao_sistolica numeric,
  ADD COLUMN nu_pressao_diastolica numeric,
  ADD COLUMN ds_filtro_procedimento text,
  ADD COLUMN dt_nascimento date,
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text;

ALTER TABLE tb_fat_proced_atend_proced
  ADD COLUMN co_fat_cidadao_pec bigint,
  ADD COLUMN co_dim_tipo_ficha bigint,
  ADD COLUMN nu_uuid_ficha text,
  ADD COLUMN nu_atendimento int,
  ADD COLUMN dt_nascimento date;

ALTER TABLE tb_fat_visita_domiciliar
  ADD COLUMN st_acomp_recem_nascido int,
  ADD COLUMN st_acomp_crianca int,
  ADD COLUMN nu_peso double precision,
  ADD COLUMN nu_altura double precision,
  ADD COLUMN nu_medicao_pressao_arterial text,
  ADD COLUMN dt_nascimento date,
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text;

ALTER TABLE tb_fat_atividade_coletiva
  ADD COLUMN ds_filtro_pratica_em_saude text,
  ADD COLUMN co_dim_procedimento bigint;

ALTER TABLE tb_fat_atvdd_coletiva_part
  ADD COLUMN co_dim_tipo_atividade bigint,
  ADD COLUMN nu_participante_peso double precision,
  ADD COLUMN nu_participante_altura double precision,
  ADD COLUMN dt_participante_nascimento date,
  ADD COLUMN nu_cpf_participante text,
  ADD COLUMN nu_participante_cns text;

ALTER TABLE tb_fat_vacinacao
  ADD COLUMN dt_nascimento date,
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text;

ALTER TABLE tb_fat_vacinacao_vacina
  ADD COLUMN co_dim_estrategia_vacinacao bigint,
  ADD COLUMN co_dim_imunobiologico_fabrc bigint,
  ADD COLUMN no_lote text,
  ADD COLUMN nu_uuid_ficha text,
  ADD COLUMN nu_atendimento int;

ALTER TABLE tb_dim_dose_imunobiologico
  ADD COLUMN nu_identificador text;
UPDATE tb_dim_dose_imunobiologico SET nu_identificador = '1' WHERE co_seq_dim_dose_imunobiologico = 1;

ALTER TABLE tb_fat_atendimento_odonto
  ADD COLUMN nu_cpf_cidadao text,
  ADD COLUMN nu_cns text;

-- 2. Tabelas ausentes exigidas pelas CTEs reais C2-C7 (compatível PG 9.6.24)
CREATE TABLE tb_dim_tipo_participacao_atend (
  co_seq_dim_tp_particip_atend bigint PRIMARY KEY,
  nu_identificador text,
  no_tipo_participacao_atend text
);

CREATE TABLE tb_dim_estrategia_vacinacao (
  co_seq_dim_estrategia_vacnacao bigint PRIMARY KEY,
  nu_identificador text,
  no_estrategia_vacinacao text
);

CREATE TABLE tb_dim_imunobiologico_fabrcnt (
  co_seq_dim_imunobiol_fabrc bigint PRIMARY KEY,
  no_fabricante text
);

CREATE TABLE ta_pre_natal (
  co_seq_taprenatal bigint PRIMARY KEY,
  co_tipo_auditoria char(1),
  dt_auditoria timestamptz,
  co_seq_pre_natal bigint,
  co_problema bigint,
  co_prontuario bigint,
  dt_ultima_menstruacao timestamptz,
  dt_desfecho timestamptz,
  co_unico_pre_natal text,
  tp_fonte_idade_gestacional text
);

CREATE TABLE ta_atend_prof_pre_natal (
  co_atend_prof_pre_natal bigint,
  co_unico_pre_natal text
);

CREATE TABLE ta_medicao (
  co_seq_tamedicao bigint PRIMARY KEY,
  co_seq_medicao bigint,
  co_tipo_auditoria char(1),
  dt_auditoria timestamptz,
  dt_medicao timestamptz,
  co_atend_prof bigint,
  dt_ultima_menstruacao timestamptz,
  nu_medicao_ig_semanas text,
  nu_medicao_ig_dias text
);

CREATE TABLE ta_exame_requisitado (
  co_seq_taexamerequisitado bigint PRIMARY KEY,
  co_seq_exame_requisitado bigint,
  co_tipo_auditoria char(1),
  dt_auditoria timestamptz,
  co_prontuario bigint,
  dt_realizacao timestamp,
  dt_solicitacao timestamp
);

CREATE TABLE ta_exame_prenatal (
  co_seq_taexameprenatal bigint PRIMARY KEY,
  co_seq_exame_prenatal bigint,
  co_tipo_auditoria char(1),
  dt_auditoria timestamptz,
  co_exame_requisitado bigint,
  qt_semana_gestacional_eco int,
  qt_dia_gestacional_eco int,
  dt_provavel_parto_eco date
);

CREATE TABLE ta_problema (
  co_seq_taproblema bigint PRIMARY KEY,
  co_tipo_auditoria char(1),
  dt_auditoria timestamp,
  co_seq_problema bigint,
  co_ciap bigint,
  co_cid10 bigint,
  co_ultimo_problema_evolucao bigint,
  co_prontuario bigint,
  co_unico_problema text,
  nu_uuid_problema text
);

CREATE TABLE ta_problema_evolucao (
  co_seq_taproblemaevolucao bigint PRIMARY KEY,
  co_tipo_auditoria char(1),
  dt_auditoria timestamp,
  co_seq_problema_evolucao bigint,
  co_situacao_problema int,
  co_atend_prof bigint,
  co_unico_problema text,
  dt_inicio_problema date,
  dt_fim_problema date,
  co_sequencial_evolucao int
);

CREATE TABLE tb_ciap (
  co_seq_ciap bigint PRIMARY KEY,
  co_ciap text
);

CREATE TABLE tb_cid10 (
  co_cid10 bigint PRIMARY KEY,
  nu_cid10 text
);

CREATE TABLE tb_dim_ciap (
  co_seq_dim_ciap bigint PRIMARY KEY,
  nu_ciap text
);

CREATE TABLE tb_dim_cid (
  co_seq_dim_cid bigint PRIMARY KEY,
  nu_cid text
);

CREATE TABLE tb_fat_atd_ind_problemas (
  co_seq_fat_atend_ind_problemas bigserial PRIMARY KEY,
  co_fat_atd_ind bigint,
  co_fat_cidadao_pec bigint,
  co_dim_tempo bigint,
  nu_uuid_problema text,
  co_dim_cid bigint,
  co_dim_ciap bigint,
  st_avaliado numeric
);

CREATE TABLE tb_fat_atd_ind_procedimentos (
  co_seq_fat_atend_ind_proced bigserial PRIMARY KEY,
  co_fat_atd_ind bigint,
  co_fat_cidadao_pec bigint,
  co_dim_tempo bigint,
  co_dim_tipo_ficha bigint,
  co_dim_profissional_1 bigint,
  co_dim_cbo_1 bigint,
  co_dim_unidade_saude_1 bigint,
  nu_uuid_ficha text,
  nu_atendimento int,
  co_dim_procedimento_avaliado bigint,
  co_dim_procedimento_solicitado bigint
);

CREATE TABLE tb_fat_atd_ind_exames (
  co_seq_fat_atend_ind_exames bigserial PRIMARY KEY,
  co_fat_atd_ind bigint,
  co_fat_cidadao_pec bigint,
  co_dim_tempo bigint,
  co_dim_tipo_ficha bigint,
  co_dim_profissional_1 bigint,
  co_dim_cbo_1 bigint,
  co_dim_unidade_saude_1 bigint,
  nu_uuid_ficha text,
  nu_atendimento int,
  co_dim_procedimento bigint,
  dt_realizacao date
);

CREATE TABLE tb_fat_atvdd_coletiva_ext (
  co_seq_fat_atvdd_cltv_ext bigserial PRIMARY KEY,
  co_fat_atividade_coletiva bigint,
  co_dim_tempo bigint,
  st_prat_saude_antropometria int,
  co_dim_procedimento bigint
);

CREATE TABLE tb_proced (
  co_seq_proced bigint PRIMARY KEY,
  co_proced text,
  dt_competencia text,
  st_ativo int
);

CREATE TABLE rl_proced_cbo (
  co_proced bigint,
  co_cbo bigint,
  dt_competencia text,
  st_ativo int
);

-- 3. Dimensão de tempo completa (2021-01-01..2026-09-30 + nascimentos)
INSERT INTO tb_dim_tempo (co_seq_dim_tempo, dt_registro)
SELECT to_char(d, 'YYYYMMDD')::int, d::date
FROM generate_series('2021-01-01'::date, '2026-09-30'::date, interval '1 day') d
ON CONFLICT (co_seq_dim_tempo) DO NOTHING;

INSERT INTO tb_dim_tempo (co_seq_dim_tempo, dt_registro) VALUES
  (19550101, '1955-01-01'),
  (19600101, '1960-01-01'),
  (19650315, '1965-03-15'),
  (19680110, '1968-01-10'),
  (19700510, '1970-05-10'),
  (19710601, '1971-06-01'),
  (19900410, '1990-04-10'),
  (19920110, '1992-01-10'),
  (19930303, '1993-03-03'),
  (19950215, '1995-02-15'),
  (19960320, '1996-03-20'),
  (19980410, '1998-04-10'),
  (20120510, '2012-05-10'),
  (20991231, '2099-12-31')
ON CONFLICT (co_seq_dim_tempo) DO NOTHING;

-- 4. Unidade 9900007, Equipes eSF 70 (9900000005) e eAP 76 (9900000006), Profissionais e Catálogos
INSERT INTO tb_tipo_equipe VALUES (4, '76', 'Equipe de Atenção Primária');
INSERT INTO tb_unidade_saude (co_seq_unidade_saude, nu_cnes, no_unidade_saude, st_ativo, co_localidade_endereco, tp_unidade_saude)
VALUES (7, '9900007', 'Unidade sintética C2-C7', 1, 1, 1);
INSERT INTO tb_equipe (co_unidade_saude, nu_ine, no_equipe, st_ativo, tp_equipe, co_seq_equipe) VALUES
  (7, '9900000005', 'Equipe sintética eSF C2-C7', 1, 1, 5),
  (7, '9900000006', 'Equipe sintética eAP C2-C7', 1, 4, 6);
INSERT INTO tb_dim_equipe VALUES (5, '9900000005'), (6, '9900000006');
INSERT INTO tb_dim_unidade_saude VALUES (7, '9900007');

INSERT INTO tb_dim_cbo (co_seq_dim_cbo, nu_cbo, no_cbo) VALUES
  (5, '223565', 'Enfermeiro ESF'),
  (6, '223415', 'Farmacêutico'),
  (7, '223293', 'Cirurgião-dentista ESF'),
  (8, '322415', 'Técnico em saúde bucal');

INSERT INTO tb_cbo (co_cbo, co_cbo_2002, no_cbo) VALUES
  (1, '225142', 'Médico ESF'),
  (4, '515105', 'ACS'),
  (6, '223415', 'Farmacêutico'),
  (8, '322415', 'TSB');

INSERT INTO tb_dim_profissional (co_seq_dim_profissional, nu_cns, st_registro_valido, no_profissional) VALUES
  (3, '700000000000013', 1, 'Enfermeira C2-C7'),
  (4, '700000000000021', 1, 'Farmacêutico C4'),
  (5, '700000000000056', 1, 'Dentista C3'),
  (6, '700000010000016', 1, 'TSB C2-C3');

INSERT INTO tb_dim_tipo_ficha (co_seq_dim_tipo_ficha, nu_identificador, ds_tipo_ficha) VALUES
  (6, '6', 'Atividade coletiva'),
  (9, '9', 'PEC');
INSERT INTO tb_dim_tipo_atendimento (co_seq_dim_tipo_atendimento, nu_identificador) VALUES
  (11, '2'), (12, '3'), (13, '6');
INSERT INTO tb_dim_tipo_participacao_atend VALUES
  (1, '1', 'Presencial (1)'), (2, '2', 'Presencial (2)'), (3, '3', 'Remoto');
INSERT INTO tb_dim_tipo_atividade VALUES (5, '05'), (6, '06');
INSERT INTO tb_dim_desfecho_visita VALUES (4, '-');

INSERT INTO tb_dim_estrategia_vacinacao VALUES (1, '1', 'ROTINA'), (5, '5', 'CAMPANHA');
INSERT INTO tb_dim_imunobiologico_fabrcnt VALUES (1, 'INSTITUTO BUTANTAN'), (2, 'FIOCRUZ');
INSERT INTO tb_dim_imunobiologico VALUES
  (3, '67', 'HPV4', 'Vacina HPV quadrivalente', 1),
  (4, '57', 'DTPA', 'Vacina dTpa', 1),
  (5, '43', 'HEXA', 'Vacina Hexavalente', 1),
  (6, '24', 'SCR', 'Vacina Tríplice Viral', 1),
  (7, '26', 'VPC10', 'Vacina Pneumocócica 10V', 1);
INSERT INTO tb_dim_dose_imunobiologico (co_seq_dim_dose_imunobiologico, no_dose_imunobiologico, nu_identificador) VALUES
  (2, '2ª dose', '2'),
  (8, 'Dose única', '8'),
  (9, 'Reforço/Única', '9'),
  (10, 'Outra', '10');

INSERT INTO tb_dim_procedimento (co_seq_dim_procedimento, co_proced, ds_proced) VALUES
  (201, '0202010503', 'Dosagem de hemoglobina glicosilada'),
  (202, '0301040095', 'Exame do pé diabético'),
  (203, '0301100039', 'Aferição de pressão arterial'),
  (204, '0101040024', 'Avaliação antropométrica'),
  (205, '0101040075', 'Medição de altura'),
  (206, '0101040083', 'Medição de peso'),
  (207, '0301010250', 'Teleconsulta na atenção primária'),
  (208, '0201020084', 'Autocoleta para teste molecular HPV'),
  (209, '0202100251', 'Teste molecular HPV'),
  (210, '0201020033', 'Exame citopatológico'),
  (211, '0204030188', 'Mamografia bilateral'),
  (212, '0214010074', 'Teste rápido para sífilis'),
  (213, '0214010040', 'Teste rápido para HIV'),
  (214, '0214010104', 'Teste rápido para hepatite B'),
  (215, '0214010090', 'Teste rápido para hepatite C');

INSERT INTO tb_dim_ciap VALUES
  (1, 'T90'), (2, 'K86'), (3, 'W78'), (4, 'W82'), (5, 'ABP004'), (6, 'W90'), (7, 'X04');
INSERT INTO tb_ciap VALUES
  (1, 'T90'), (2, 'K86'), (3, 'W78'), (4, 'W82'), (5, 'ABP004'), (6, 'W90'), (7, 'X04');
INSERT INTO tb_dim_cid VALUES
  (1, 'E10'), (2, 'I10'), (3, 'Z340'), (4, 'O039'), (5, 'Z390');
INSERT INTO tb_cid10 VALUES
  (1, 'E10'), (2, 'I10'), (3, 'Z340'), (4, 'O039'), (5, 'Z390');

-- 5. Profissionais para Cenário C (assignment.ine em 9900007)
-- Prof 121: lotado exclusivamente em 9900000005 (deve receber 403 em 9900000006)
-- Prof 122: lotado em 9900000005 e 9900000006 (2 ines distintos -> 403 ao omitir ine em /local/acs/timeline)
INSERT INTO tb_usuario VALUES (121, 0, NULL), (122, 0, NULL);
INSERT INTO tb_prof (co_seq_prof, nu_cpf, co_usuario, no_civil_profissional) VALUES
  (121, '09900012100', 121, 'Enfermeira Equipe 05'),
  (122, '09900012291', 122, 'Enfermeira Multi Equipe 05-06');
INSERT INTO tb_ator_papel VALUES
  (121, 121, 1, 'LOTACAO'),
  (122, 122, 1, 'LOTACAO'),
  (123, 122, 1, 'LOTACAO');
INSERT INTO tb_lotacao VALUES
  (121, 121, 102, 7, 5, NULL),
  (122, 122, 102, 7, 5, NULL),
  (123, 122, 102, 7, 6, NULL);
INSERT INTO tb_perfil VALUES (103, 'Enfermeiro', 1);
INSERT INTO tb_perfil_recurso VALUES
  (103, 'Relatórios'),
  (103, 'Relatórios/Produção/Visita domiciliar'),
  (103, 'Acompanhamentos/Cidadãos vinculados');
INSERT INTO rl_ator_papel_perfil VALUES (121, 103), (122, 103), (123, 103);

-- 6. Cidadãos sintéticos 201..215 (C2-C7) + 220..269 (paginação C6 > 50) + 299 (âncora inativa 2026-09-15)
INSERT INTO tb_cidadao (co_seq_cidadao, no_cidadao, no_social, nu_cpf, nu_cns, dt_nascimento, dt_obito,
  st_ativo_para_exibicao, st_ativo, st_faleceu, no_mae, nu_micro_area, st_fora_area, no_sexo) VALUES
  (201, 'C2 Crianca Completa',       NULL, '99000020166', '700000009920107', '2024-08-15', NULL, 1, 1, 0, 'Mae C2 201',  '01', 0, 'MASCULINO'),
  (202, 'C2 Crianca Em Curso',       NULL, '99000020247', '700000009920204', '2026-07-01', NULL, 1, 1, 0, ' =1+1',       '02', 0, 'FEMININO'),
  (203, 'C2 Crianca eAP',            NULL, '99000020328', '700000009920301', '2024-08-20', NULL, 1, 1, 0, 'Mae C2 203',  '01', 0, 'MASCULINO'),
  (204, 'C3 Gestante Completa',      NULL, '99000020409', '700000009920409', '1995-02-15', NULL, 1, 1, 0, 'Mae C3 204',  '01', 0, 'FEMININO'),
  (205, 'C3 Gestante IG Sem DUM',    NULL, '99000020590', '700000009920506', '1998-04-10', NULL, 1, 1, 0, 'Mae C3 205',  '02', 0, 'FEMININO'),
  (206, 'C3 Gestante Aborto Excl',   NULL, '99000020670', '700000009920603', '1992-01-10', NULL, 1, 1, 0, 'Mae C3 206',  '01', 0, 'FEMININO'),
  (207, 'C3 Gestante eAP',           NULL, '99000020751', '700000009920700', '1996-03-20', NULL, 1, 1, 0, 'Mae C3 207',  '01', 0, 'FEMININO'),
  (208, 'C4 C6 Diabetes Idoso Comp', NULL, '99000020832', '700000009920808', '1960-01-01', NULL, 1, 1, 0, 'Mae C4 208',  '01', 0, 'MASCULINO'),
  (209, 'C4 C5 C6 Borda ACS',        NULL, '99000020913', '700000009920905', '1965-03-15', NULL, 1, 1, 0, E'\n=1+1',     '02', 0, 'MASCULINO'),
  (210, 'C5 Hipertenso eAP',         NULL, '99000021057', '700000009921006', '1970-05-10', NULL, 1, 1, 0, 'Mae C5 210',  '01', 0, 'MASCULINO'),
  (211, 'C7 Mulher 55a HPV60m Mam',  NULL, '99000021138', '700000009921103', '1971-06-01', NULL, 1, 1, 0, 'Mae C7 211',  '01', 0, 'FEMININO'),
  (212, 'C7 Menina 14a HPV4',        NULL, '99000021219', '700000009921200', '2012-05-10', NULL, 1, 1, 0, 'Mae C7 212',  '02', 0, 'FEMININO'),
  (213, 'C7 Mulher 36a Fora Janela', NULL, '99000021308', '700000009921308', '1990-04-10', NULL, 1, 1, 0, 'Mae C7 213',  '01', 0, 'FEMININO'),
  (214, 'C7 Mulher 58a Autocoleta',  NULL, '99000021480', '700000009921405', '1968-01-10', NULL, 1, 1, 0, 'Mae C7 214',  '01', 0, 'FEMININO'),
  (215, 'C3 Gestante Dois Ciclos',   NULL, '99000021561', '700000009921502', '1993-03-03', NULL, 1, 1, 0, 'Mae C3 215',  '01', 0, 'FEMININO'),
  (299, 'Ancora Temporal Inativa',   NULL, NULL,          NULL,              '1980-01-01', NULL, 0, 0, 0, NULL,          '01', 0, 'MASCULINO');

-- 50 idosos homens para testar paginação real (pageSize = 50 -> 52 no total em C6)
WITH base AS (
  SELECT i,
    ARRAY(SELECT substr(lpad((990000000 + i)::text, 9, '0'), k, 1)::int FROM generate_series(1, 9) k) AS d
  FROM generate_series(220, 269) i
), calc1 AS (
  SELECT i, d,
    (((d[1]*10 + d[2]*9 + d[3]*8 + d[4]*7 + d[5]*6 + d[6]*5 + d[7]*4 + d[8]*3 + d[9]*2) * 10) % 11 % 10) AS d10
  FROM base
), calc2 AS (
  SELECT i,
    lpad((990000000 + i)::text, 9, '0') || d10::text ||
    ((((d[1]*11 + d[2]*10 + d[3]*9 + d[4]*8 + d[5]*7 + d[6]*6 + d[7]*5 + d[8]*4 + d[9]*3 + d10*2) * 10) % 11 % 10))::text AS cpf
  FROM calc1
)
INSERT INTO tb_cidadao (co_seq_cidadao, no_cidadao, nu_cpf, dt_nascimento, st_ativo_para_exibicao, st_ativo, st_faleceu, no_mae, nu_micro_area, st_fora_area, no_sexo)
SELECT i, 'Idoso Paginacao C6 ' || lpad((i - 219)::text, 2, '0'), cpf, '1955-01-01', 1, 1, 0, 'Mae Idoso ' || i, '01', 0, 'MASCULINO'
FROM calc2;

INSERT INTO ta_cidadao (
  co_seq_tacidadao, co_seq_cidadao, no_cidadao, no_social, nu_cpf, nu_cns, dt_nascimento, dt_obito,
  st_ativo_para_exibicao, st_ativo, st_faleceu, co_tipo_auditoria, st_fora_area, dt_auditoria,
  no_sexo, tp_identidade_genero, st_infrm_identidade_genero
)
SELECT
  co_seq_cidadao, co_seq_cidadao, no_cidadao, no_social, nu_cpf, nu_cns, dt_nascimento, dt_obito,
  st_ativo_para_exibicao, st_ativo, st_faleceu, 'I', st_fora_area, timestamp '2024-01-01 00:00:00',
  no_sexo, NULL, 0
FROM tb_cidadao WHERE co_seq_cidadao BETWEEN 201 AND 269;

INSERT INTO tb_fat_cidadao_pec (
  co_seq_fat_cidadao_pec, co_cidadao, st_deletar, co_dim_tempo_nascimento, nu_cpf_cidadao, nu_cns
)
SELECT
  co_seq_cidadao, co_seq_cidadao, 0, to_char(dt_nascimento, 'YYYYMMDD')::bigint, nu_cpf, nu_cns
FROM tb_cidadao WHERE co_seq_cidadao BETWEEN 201 AND 269;

INSERT INTO tb_cidadao_vinculacao_equipe (nu_cnes, nu_ine, co_cidadao, st_saida_cadastro_obito, st_saida_cadastro_territorio, co_unico_cadastro_individual)
SELECT '9900007',
  CASE WHEN co_seq_cidadao IN (203, 207, 210) THEN '9900000006' ELSE '9900000005' END,
  co_seq_cidadao, 0, 0, 'cad-c27-' || co_seq_cidadao
FROM tb_cidadao WHERE co_seq_cidadao BETWEEN 201 AND 269;

INSERT INTO ta_cidadao_vinculacao_equipe (
  co_cidadao, nu_cnes, nu_ine, co_tipo_auditoria, st_saida_cadastro_obito, st_saida_cadastro_territorio,
  dt_auditoria, dt_atualizacao_cadastro, co_seq_tacidadaovinculacaoequp, co_unico_cadastro_individual, st_usar_cadastro_individual
)
SELECT
  co_seq_cidadao, '9900007',
  CASE WHEN co_seq_cidadao IN (203, 207, 210) THEN '9900000006' ELSE '9900000005' END,
  'I', 0, 0, timestamp '2024-01-01 00:00:00', timestamptz '2026-07-15 12:00:00Z',
  co_seq_cidadao, 'cad-c27-' || co_seq_cidadao, 1
FROM tb_cidadao WHERE co_seq_cidadao BETWEEN 201 AND 269;

INSERT INTO tb_fat_cad_individual (
  nu_uuid_ficha, co_dim_tempo, co_dim_tempo_validade, co_dim_tipo_ficha, co_fat_cidadao_pec,
  co_dim_equipe, co_dim_unidade_saude, st_responsavel_familiar, st_recusa_cadastro, nu_micro_area, dt_nascimento
)
SELECT
  'cad-c27-' || co_seq_cidadao, 20260715, 20991231, 3, co_seq_cidadao,
  CASE WHEN co_seq_cidadao IN (203, 207, 210) THEN 6 ELSE 5 END,
  7, 1, 0, nu_micro_area, dt_nascimento
FROM tb_cidadao WHERE co_seq_cidadao BETWEEN 201 AND 269;

INSERT INTO tb_prontuario (co_seq_prontuario, co_cidadao)
SELECT co_seq_cidadao, co_seq_cidadao FROM tb_cidadao WHERE co_seq_cidadao IN (204, 205, 206, 207, 208, 209, 210, 215);

-- 7. Prontuários, problemas e evoluções (C4/C5) e pré-natal (C3)
INSERT INTO tb_atend (co_seq_atend, dt_inicio, dt_fim, co_equipe, co_unidade_saude, co_prontuario, st_atend) VALUES
  (204, '2026-07-01 09:00', '2026-07-01 09:20', 5, 7, 205, 4),
  (208, '2026-05-10 09:00', '2026-05-10 09:20', 5, 7, 208, 4),
  (209, '2025-11-10 09:00', '2025-11-10 09:20', 5, 7, 209, 4),
  (210, '2026-07-05 09:00', '2026-07-05 09:20', 6, 7, 210, 4),
  -- Registro de atendimento na origem em 2026-10-05 para manter freshness.stale=true (lagDays > 2 sobre factsThrough=2026-09-15)
  (299, '2026-10-05 09:00', '2026-10-05 09:15', 5, 7, 208, 4);

INSERT INTO tb_atend_prof (co_seq_atend_prof, co_atend, st_cancelado, tp_atend_prof, dt_inicio) VALUES
  (205, 204, 0, 1, '2026-07-01 09:00'),
  (208, 208, 0, 1, '2026-05-10 09:00'),
  (209, 209, 0, 1, '2025-11-10 09:00'),
  (210, 210, 0, 1, '2026-07-05 09:00');

INSERT INTO ta_problema (co_seq_taproblema, co_tipo_auditoria, dt_auditoria, co_seq_problema, co_ciap, co_cid10, co_ultimo_problema_evolucao, co_prontuario, co_unico_problema, nu_uuid_problema) VALUES
  (204, 'I', '2025-10-01', 204, 3, 3, NULL, 204, 'up-204', 'prob-204'),
  (205, 'I', '2026-07-01', 205, 3, 3, NULL, 205, 'up-205', 'prob-205'),
  (206, 'I', '2026-03-15', 206, 4, 4, NULL, 206, 'up-206', 'prob-206'),
  (207, 'I', '2026-07-01', 207, 3, 3, NULL, 207, 'up-207', 'prob-207'),
  (208, 'I', '2026-05-10', 208, 1, NULL, 208, 208, 'up-208', 'prob-208'),
  (2091, 'I', '2025-11-10', 2091, NULL, 1, 2091, 209, 'up-2091', 'prob-2091'),
  (2092, 'I', '2025-11-10', 2092, 2, NULL, 2092, 209, 'up-2092', 'prob-2092'),
  (210, 'I', '2026-07-05', 210, NULL, 2, 210, 210, 'up-210', 'prob-210'),
  (2151, 'I', '2025-09-15', 2151, 3, 3, NULL, 215, 'up-2151', 'prob-2151'),
  (2152, 'I', '2026-07-10', 2152, 3, 3, NULL, 215, 'up-2152', 'prob-2152');

INSERT INTO ta_problema_evolucao (co_seq_taproblemaevolucao, co_tipo_auditoria, dt_auditoria, co_seq_problema_evolucao, co_situacao_problema, co_atend_prof, co_unico_problema, dt_inicio_problema, dt_fim_problema, co_sequencial_evolucao) VALUES
  (208,  'I', '2026-05-10', 208,  0, 208, 'up-208',  '2026-05-10', NULL, 0),
  (2091, 'I', '2025-11-10', 2091, 0, 209, 'up-2091', '2025-11-10', NULL, 0),
  (2092, 'I', '2025-11-10', 2092, 0, 209, 'up-2092', '2025-11-10', NULL, 0),
  (210,  'I', '2026-07-05', 210,  0, 210, 'up-210',  '2026-07-05', NULL, 0);

INSERT INTO ta_pre_natal (co_seq_taprenatal, co_tipo_auditoria, dt_auditoria, co_seq_pre_natal, co_problema, co_prontuario, dt_ultima_menstruacao, dt_desfecho, co_unico_pre_natal, tp_fonte_idade_gestacional) VALUES
  (204,  'I', '2025-10-01', 204,  204,  204, '2025-09-20 00:00-03', '2026-06-25 00:00-03', 'pn-204',  'DUM'),
  -- 205: dt_ultima_menstruacao IS NULL -> fallback ta_medicao via ta_atend_prof_pre_natal (4w2d em 2026-07-01 => DUM = 2026-06-01)
  (205,  'I', '2026-07-01', 205,  205,  205, NULL,                  NULL,                  'pn-205',  'IG'),
  (206,  'I', '2026-03-15', 206,  206,  206, '2026-03-01 00:00-03', NULL,                  'pn-206',  'DUM'),
  (207,  'I', '2026-07-01', 207,  207,  207, '2026-06-01 00:00-03', NULL,                  'pn-207',  'DUM'),
  -- 215: Dois ciclos sucessivos sem dt_desfecho (NAO deve fundir nem marcar ambiguous_end)
  (2151, 'I', '2025-09-15', 2151, 2151, 215, '2025-09-01 00:00-03', NULL,                  'pn-2151', 'DUM'),
  (2152, 'I', '2026-07-10', 2152, 2152, 215, '2026-07-01 00:00-03', NULL,                  'pn-2152', 'DUM');

INSERT INTO ta_atend_prof_pre_natal (co_atend_prof_pre_natal, co_unico_pre_natal) VALUES (205, 'pn-205');
INSERT INTO ta_medicao (co_seq_tamedicao, co_seq_medicao, co_tipo_auditoria, dt_auditoria, dt_medicao, co_atend_prof, dt_ultima_menstruacao, nu_medicao_ig_semanas, nu_medicao_ig_dias) VALUES
  (205, 205, 'I', '2026-07-01 09:00-03', '2026-07-01 09:00-03', 205, NULL, '4', '2');

-- 8. Atendimentos individuais (MIAI)
INSERT INTO tb_fat_atendimento_individual (
  co_seq_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, co_dim_tipo_ficha, co_dim_tipo_atendimento,
  co_dim_equipe_1, co_dim_unidade_saude_1, co_dim_cbo_1, co_dim_profissional_1, co_dim_tp_particip_cidadao,
  dt_nascimento, nu_cpf_cidadao, nu_cns, nu_uuid_ficha, nu_atendimento,
  nu_peso, nu_altura, nu_pressao_sistolica, nu_pressao_diastolica,
  ds_filtro_ciaps, ds_filtro_cids, ds_filtro_proced_avaliados, ds_filtro_proced_solicitados
) VALUES
  -- Âncora histórica >= 2021-08-01 e âncora de corte 2026-09-15 (cidadão inativo 299)
  (1000, 299, 20210801, 1, 10, 5, 7, 1, 1, 2, '1980-01-01', NULL, NULL, 'miai-hist', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (1001, 299, 20260915, 1, 10, 5, 7, 1, 1, 2, '1980-01-01', NULL, NULL, 'miai-cut',  1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  -- C2 201 (criança completa): 1ª consulta <=30d (2024-09-01, peso no MIAI + altura no MIP em 2024-10-01, mais 8 consultas com peso+altura)
  (1010, 201, 20240901, 1, 10, 5, 7, 5, 3, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-1', 1, 3.8, 51.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1011, 201, 20241001, 1, 10, 5, 7, 1, 1, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-2', 1, 4.5, NULL, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1012, 201, 20241101, 1, 10, 5, 7, 5, 3, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-3', 1, 5.2, 56.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1013, 201, 20241201, 1, 10, 5, 7, 1, 1, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-4', 1, 5.8, 59.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1014, 201, 20250201, 1, 10, 5, 7, 5, 3, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-5', 1, 6.8, 63.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1015, 201, 20250401, 1, 10, 5, 7, 1, 1, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-6', 1, 7.6, 67.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1016, 201, 20250601, 1, 10, 5, 7, 5, 3, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-7', 1, 8.2, 70.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1017, 201, 20250801, 1, 10, 5, 7, 1, 1, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-8', 1, 8.9, 73.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1018, 201, 20260201, 1, 10, 5, 7, 5, 3, 2, '2024-08-15', '99000020166', '700000009920107', 'miai-201-9', 1, 10.2, 80.0, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  -- C2 202 (em curso): 1ª consulta em 2026-07-15 (A=met) + 8 dias de peso+altura por Enfermeira (CBO 223565 -> 8 < 9) + 1 dia por TSB 322415 (NÃO deve contar em antropometria C2-C)
  (1020, 202, 20260715, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-1', 1, NULL, NULL, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  (1021, 202, 20260720, 1, 10, 5, 7, 8, 6, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-2', 1, 3.9, 52.0, NULL, NULL, NULL, NULL, NULL, NULL),
  (1022, 202, 20260702, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m1', 1, 3.2, 49.0, NULL, NULL, NULL, NULL, NULL, NULL),
  (1023, 202, 20260704, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m2', 1, 3.3, 49.5, NULL, NULL, NULL, NULL, NULL, NULL),
  (1024, 202, 20260706, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m3', 1, 3.4, 50.0, NULL, NULL, NULL, NULL, NULL, NULL),
  (1025, 202, 20260708, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m4', 1, 3.5, 50.3, NULL, NULL, NULL, NULL, NULL, NULL),
  (1026, 202, 20260710, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m5', 1, 3.6, 50.6, NULL, NULL, NULL, NULL, NULL, NULL),
  (1027, 202, 20260712, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m6', 1, 3.7, 51.0, NULL, NULL, NULL, NULL, NULL, NULL),
  (1028, 202, 20260713, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m7', 1, 3.75, 51.3, NULL, NULL, NULL, NULL, NULL, NULL),
  (1029, 202, 20260714, 1, 10, 5, 7, 5, 3, 2, '2026-07-01', '99000020247', '700000009920204', 'miai-202-m8', 1, 3.8, 51.5, NULL, NULL, NULL, NULL, NULL, NULL),
  -- C2 203 (eAP 76): apenas 1ª consulta (A=met; D=met automático eAP)
  (1030, 203, 20240905, 1, 10, 6, 7, 5, 3, 2, '2024-08-20', '99000020328', '700000009920301', 'miai-203-1', 1, NULL, NULL, NULL, NULL, 'ABP004', NULL, NULL, NULL),
  -- C3 204 (gestante completa): 7 consultas pré-natal (1ª <=84d em 2025-10-01), 7 peso+altura (sem 3224), 7 PA (incl. TSB 322415), exames 1º e 3º trim, puerpério
  (1040, 204, 20251001, 1, 10, 5, 7, 5, 3, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-1', 1, 62.0, 164.0, 110, 70, 'W78', NULL, '0214010074|0214010040|0214010104|0214010090', NULL),
  (1041, 204, 20251105, 1, 10, 5, 7, 1, 1, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-2', 1, 63.0, 164.0, NULL, NULL, 'W78', NULL, NULL, NULL),
  (1042, 204, 20251210, 1, 10, 5, 7, 5, 3, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-3', 1, 64.5, 164.0, NULL, NULL, 'W78', NULL, NULL, NULL),
  (1043, 204, 20260115, 1, 10, 5, 7, 1, 1, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-4', 1, 66.0, 164.0, NULL, NULL, 'W78', NULL, NULL, NULL),
  (1044, 204, 20260220, 1, 10, 5, 7, 5, 3, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-5', 1, 68.0, 164.0, NULL, NULL, 'W78', NULL, NULL, NULL),
  (1045, 204, 20260410, 1, 10, 5, 7, 1, 1, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-6', 1, 70.0, 164.0, NULL, NULL, 'W78', NULL, '0214010074|0214010040', NULL),
  (1046, 204, 20260515, 1, 10, 5, 7, 5, 3, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-7', 1, 71.5, 164.0, NULL, NULL, 'W78', NULL, NULL, NULL),
  -- PA por TSB 322415 em 6 datas distintas (provando que 3224 conta em PA e não conta em antropometria)
  (1047, 204, 20251112, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa1', 1, 99.0, 164.0, 115, 75, NULL, NULL, NULL, NULL),
  (1048, 204, 20251218, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa2', 1, NULL, NULL, 115, 75, NULL, NULL, NULL, NULL),
  (1049, 204, 20260122, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa3', 1, NULL, NULL, 115, 75, NULL, NULL, NULL, NULL),
  (1050, 204, 20260226, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa4', 1, NULL, NULL, 115, 75, NULL, NULL, NULL, NULL),
  (1051, 204, 20260416, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa5', 1, NULL, NULL, 115, 75, NULL, NULL, NULL, NULL),
  (1052, 204, 20260521, 1, 10, 5, 7, 8, 6, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-pa6', 1, NULL, NULL, 115, 75, NULL, NULL, NULL, NULL),
  -- Consulta puerperal (<= 42d de 2026-06-25)
  (1053, 204, 20260705, 1, 10, 5, 7, 5, 3, 2, '1995-02-15', '99000020409', '700000009920409', 'miai-204-puerp', 1, NULL, NULL, NULL, NULL, 'W90', NULL, NULL, NULL),
  -- C3 205 (dum IS NULL, IG -> 2026-06-01): 1ª consulta 2026-07-01 (A=met)
  (1060, 205, 20260701, 1, 10, 5, 7, 5, 3, 2, '1998-04-10', '99000020590', '700000009920506', 'miai-205-1', 1, NULL, NULL, NULL, NULL, 'W78', NULL, NULL, NULL),
  -- C3 207 (eAP): 1ª consulta 2026-07-01 (A,E,J=met)
  (1070, 207, 20260701, 1, 10, 6, 7, 5, 3, 2, '1996-03-20', '99000020751', '700000009920700', 'miai-207-1', 1, NULL, NULL, NULL, NULL, 'W78', NULL, NULL, NULL),
  -- C3 215 (2 ciclos sucessivos sem dt_desfecho): apenas 1ª consulta em cada ciclo (ciclo 1 completed A=met 10pts; ciclo 2 ongoing A=met 10pts)
  (1150, 215, 20250920, 1, 10, 5, 7, 5, 3, 2, '1993-03-03', '99000021561', '700000009921502', 'miai-215-1', 1, NULL, NULL, NULL, NULL, 'W78', NULL, NULL, NULL),
  (1151, 215, 20260715, 1, 10, 5, 7, 5, 3, 2, '1993-03-03', '99000021561', '700000009921502', 'miai-215-2', 1, NULL, NULL, NULL, NULL, 'W78', NULL, NULL, NULL),
  -- C4 + C6 208 (completo): problema T90 + consulta + PA em 2026-07-10 + peso em 2026-05-15 (altura no MIP mesmo dia)
  (1080, 208, 20260510, 1, 10, 5, 7, 1, 1, 2, '1960-01-01', '99000020832', '700000009920808', 'miai-208-diag', 1, NULL, NULL, NULL, NULL, 'T90', NULL, NULL, NULL),
  (1081, 208, 20260515, 1, 10, 5, 7, 5, 3, 2, '1960-01-01', '99000020832', '700000009920808', 'miai-208-peso', 1, 74.0, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (1082, 208, 20260710, 1, 10, 5, 7, 5, 3, 2, '1960-01-01', '99000020832', '700000009920808', 'miai-208-cons', 1, NULL, NULL, 120, 80, NULL, NULL, NULL, NULL),
  -- C4 + C5 + C6 209 (bordas): diag E10 + K86 e consulta em 2025-11-10 (fora de 6m, dentro de 12m -> C6 consultation=met, C4/C5 consultation=pending)
  (1090, 209, 20251110, 1, 10, 5, 7, 1, 1, 2, '1965-03-15', '99000020913', '700000009920905', 'miai-209-diag', 1, NULL, NULL, NULL, NULL, 'K86', 'E10', NULL, NULL),
  -- C5 210 (eAP): diag I10 + consulta + PA em 2026-07-05 (75 pts com eAP visits)
  (1100, 210, 20260705, 1, 10, 6, 7, 1, 1, 2, '1970-05-10', '99000021057', '700000009921006', 'miai-210-diag', 1, NULL, NULL, 125, 80, NULL, 'I10', NULL, NULL),
  -- C7 211 (55a): 0202100251 avaliado em 2022-01-15 (60m >= 2026-01), mamografia 0204030188 solicitada em 2025-05-10, consulta sexual X04 em 2026-07-10
  (1110, 211, 20220115, 1, 10, 5, 7, 5, 3, 2, '1971-06-01', '99000021138', '700000009921103', 'miai-211-hpv', 1, NULL, NULL, NULL, NULL, NULL, NULL, '0202100251', NULL),
  (1111, 211, 20250510, 1, 10, 5, 7, 1, 1, 2, '1971-06-01', '99000021138', '700000009921103', 'miai-211-mam', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '0204030188'),
  (1112, 211, 20260710, 1, 10, 5, 7, 5, 3, 2, '1971-06-01', '99000021138', '700000009921103', 'miai-211-sex', 1, NULL, NULL, NULL, NULL, 'X04', NULL, NULL, NULL),
  -- C7 213 (36a): citopatológico 0201020033 em 2021-01-10 (fora de 36m -> pending)
  (1130, 213, 20210110, 1, 10, 5, 7, 5, 3, 2, '1990-04-10', '99000021308', '700000009921308', 'miai-213-old', 1, NULL, NULL, NULL, NULL, NULL, NULL, '0201020033', NULL),
  -- C7 214 (58a): mamografia 0204030188 em 2023-01-10 (fora de 24m -> D pending)
  (1140, 214, 20230110, 1, 10, 5, 7, 1, 1, 2, '1968-01-10', '99000021480', '700000009921405', 'miai-214-old', 1, NULL, NULL, NULL, NULL, NULL, NULL, '0204030188', NULL);

INSERT INTO tb_fat_atd_ind_problemas (co_fat_atd_ind, co_fat_cidadao_pec, co_dim_tempo, nu_uuid_problema, co_dim_cid, co_dim_ciap, st_avaliado) VALUES
  (1080, 208, 20260510, 'prob-208',  NULL, 1, 1),
  (1090, 209, 20251110, 'prob-2091', 1, NULL, 1),
  (1090, 209, 20251110, 'prob-2092', NULL, 2, 1),
  (1100, 210, 20260705, 'prob-210',  2, NULL, 1);

-- 9. Procedimentos (MIP tb_fat_proced_atend + tb_fat_proced_atend_proced)
-- C2 201: altura no MIP no mesmo dia do peso no MIAI (2024-10-01)
INSERT INTO tb_fat_proced_atend (
  co_fat_cidadao_pec, co_dim_tempo, nu_uuid_ficha, nu_atendimento, co_dim_tipo_ficha,
  co_dim_profissional, co_dim_cbo, co_dim_equipe, co_dim_unidade_saude, dt_nascimento, nu_cpf_cidadao, nu_cns, nu_altura
) VALUES
  (201, 20241001, 'mip-201-alt', 1, 7, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107', 53.5),
  -- Âncora para tb_fat_proced_atend terminar em 2026-08-31
  (299, 20260831, 'mip-cut', 1, 7, 1, 1, 5, 7, '1980-01-01', NULL, NULL, NULL);

-- C4 208: HbA1c (0202010503) por Farmacêutico (CBO 223415 = 6) em 2026-07-20, pés em 2025-11-20, altura 0101040075 em 2026-05-15 (mesmo dia do peso MIAI)
-- C7 214: autocoleta HPV 0201020084 no MIP por Enfermeira (223565 = 5) em 2026-07-05
-- Âncora tb_fat_proced_atend_proced em 2026-09-15 (cidadão inativo 299)
INSERT INTO tb_fat_proced_atend_proced (
  co_dim_tempo, co_dim_unidade_saude, co_dim_equipe, co_dim_cbo, co_dim_procedimento, co_dim_profissional,
  co_fat_cidadao_pec, co_dim_tipo_ficha, nu_uuid_ficha, nu_atendimento, dt_nascimento
) VALUES
  (20260515, 7, 5, 5, 205, 3, 208, 7, 'proc-208-alt',   1, '1960-01-01'),
  (20251120, 7, 5, 5, 202, 3, 208, 7, 'proc-208-pes',   1, '1960-01-01'),
  (20260720, 7, 5, 6, 201, 4, 208, 7, 'proc-208-hba1c', 1, '1960-01-01'),
  (20260705, 7, 5, 5, 208, 3, 214, 7, 'proc-214-auto',  1, '1968-01-10'),
  (20260915, 7, 5, 1, 204, 1, 299, 7, 'proc-cut',       1, '1980-01-01');

-- 10. Visitas domiciliares (ZERO linhas em 2025-10 para preservar acs/timeline(2025-10)=7!)
INSERT INTO tb_fat_visita_domiciliar (
  co_seq_fat_visita_domiciliar, co_dim_tempo, nu_uuid_ficha, co_dim_tipo_ficha, co_dim_profissional, co_dim_cbo,
  co_dim_equipe, co_dim_unidade_saude, co_fat_cidadao_pec, co_dim_desfecho_visita,
  st_acomp_recem_nascido, st_acomp_crianca, st_mot_vis_acompanhamento,
  dt_nascimento, nu_cpf_cidadao, nu_cns, nu_medicao_pressao_arterial
) VALUES
  -- C2 201: 1 visita <=30d (2024-08-25) e 1 visita <=6m (2024-11-10)
  (2011, 20240825, 'vis-201-1', 8, 2, 4, 5, 7, 201, 1, 1, 1, 1, '2024-08-15', '99000020166', '700000009920107', NULL),
  (2012, 20241110, 'vis-201-2', 8, 2, 4, 5, 7, 201, 1, 0, 1, 1, '2024-08-15', '99000020166', '700000009920107', NULL),
  -- C3 204: 3 visitas após 1ª consulta (2025-10-01) com intervalo < 30d (C3-E NÃO exige 30d!) + 1 visita puerpério (2026-06-18)
  (2041, 20251110, 'vis-204-1', 8, 2, 4, 5, 7, 204, 1, 0, 0, 1, '1995-02-15', '99000020409', '700000009920409', NULL),
  (2042, 20251115, 'vis-204-2', 8, 2, 4, 5, 7, 204, 2, 0, 0, 1, '1995-02-15', '99000020409', '700000009920409', NULL),
  (2043, 20251120, 'vis-204-3', 8, 2, 4, 5, 7, 204, 3, 0, 0, 1, '1995-02-15', '99000020409', '700000009920409', NULL),
  (2044, 20260702, 'vis-204-p', 8, 2, 4, 5, 7, 204, 1, 0, 0, 1, '1995-02-15', '99000020409', '700000009920409', NULL),
  -- C4/C6 208: 2 visitas ACS >= 30d (2025-11-01 e 2026-06-01)
  (2081, 20251101, 'vis-208-1', 8, 2, 4, 5, 7, 208, 1, 0, 0, 1, '1960-01-01', '99000020832', '700000009920808', NULL),
  (2082, 20260601, 'vis-208-2', 8, 2, 4, 5, 7, 208, 1, 0, 0, 1, '1960-01-01', '99000020832', '700000009920808', NULL),
  -- C4/C5/C6 209: 2 visitas ACS com 15d (< 30d -> visits=false) + PA por ACS 515105 em 2026-07-15 (rejeitada >= 2026-07)
  (2091, 20260701, 'vis-209-1', 8, 2, 4, 5, 7, 209, 1, 0, 0, 1, '1965-03-15', '99000020913', '700000009920905', NULL),
  (2092, 20260716, 'vis-209-2', 8, 2, 4, 5, 7, 209, 1, 0, 0, 1, '1965-03-15', '99000020913', '700000009920905', '120/80'),
  -- Âncora 2026-09-15 (cidadão inativo 299)
  (2991, 20260915, 'vis-cut',   8, 2, 4, 5, 7, 299, 1, 0, 0, 1, '1980-01-01', NULL, NULL, NULL);

-- 11. Vacinações (término em 2026-08-31 -> Cenário A 2026-08 READY, Cenário B 2026-09 insuficiente)
INSERT INTO tb_fat_vacinacao (
  co_seq_fat_vacinacao, co_fat_cidadao_pec, co_dim_tempo, nu_uuid_ficha, nu_atendimento,
  co_dim_tipo_ficha, co_dim_profissional, co_dim_cbo, co_dim_equipe, co_dim_unidade_saude,
  dt_nascimento, nu_cpf_cidadao, nu_cns
) VALUES
  -- C2 201: 3x Hexa (43), 2x SCR (24), 2x VPC10 (26)
  (2011, 201, 20241015, 'vac-201-1', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  (2012, 201, 20241215, 'vac-201-2', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  (2013, 201, 20250115, 'vac-201-3', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  (2014, 201, 20250215, 'vac-201-4', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  (2015, 201, 20250901, 'vac-201-5', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  (2016, 201, 20251101, 'vac-201-6', 1, 14, 3, 5, 5, 7, '2024-08-15', '99000020166', '700000009920107'),
  -- C3 204: dTpa (57) em 2026-02-10
  (2041, 204, 20260210, 'vac-204-1', 1, 14, 3, 5, 5, 7, '1995-02-15', '99000020409', '700000009920409'),
  -- C6 208: Influenza (33), dose '9', TRANSCRIÇÃO st_registro_anterior = 1 (sem estratégia/lote/fabricante)
  (2081, 208, 20260510, 'vac-208-1', 1, 14, 3, 5, 5, 7, '1960-01-01', '99000020832', '700000009920808'),
  -- C7 212: HPV4 (67), dose '9' em 2026-04-10
  (2121, 212, 20260410, 'vac-212-1', 1, 14, 3, 5, 5, 7, '2012-05-10', '99000021219', '700000009921200'),
  -- Âncora corte vacina em 2026-08-31
  (2991, 299, 20260831, 'vac-cut',   1, 14, 3, 5, 5, 7, '1980-01-01', NULL, NULL);

INSERT INTO tb_fat_vacinacao_vacina (
  co_seq_fat_vacinacao_vacina, co_fat_vacinacao, co_dim_unidade_saude, co_dim_equipe, co_dim_profissional,
  co_dim_imunobiologico, co_dim_dose_imunobiologico, co_dim_tempo_vacina_aplicada,
  co_dim_estrategia_vacinacao, co_dim_imunobiologico_fabrc, no_lote, nu_uuid_ficha, nu_atendimento,
  st_registro_anterior, st_aplicado_exterior
) VALUES
  (2011, 2011, 7, 5, 3, 5, 1, 20241015, 1, 1, 'L-HEXA1', 'vac-201-1', 1, 0, 0),
  (2012, 2011, 7, 5, 3, 7, 1, 20241015, 1, 1, 'L-VPC1',  'vac-201-1', 1, 0, 0),
  (2013, 2012, 7, 5, 3, 5, 2, 20241215, 1, 1, 'L-HEXA2', 'vac-201-2', 1, 0, 0),
  (2014, 2013, 7, 5, 3, 7, 2, 20250115, 1, 1, 'L-VPC2',  'vac-201-3', 1, 0, 0),
  (2015, 2014, 7, 5, 3, 5, 9, 20250215, 1, 1, 'L-HEXA3', 'vac-201-4', 1, 0, 0),
  (2016, 2015, 7, 5, 3, 6, 1, 20250901, 1, 2, 'L-SCR1',  'vac-201-5', 1, 0, 0),
  (2017, 2016, 7, 5, 3, 6, 2, 20251101, 1, 2, 'L-SCR2',  'vac-201-6', 1, 0, 0),
  (2041, 2041, 7, 5, 3, 4, 8, 20260210, 1, 1, 'L-DTPA1', 'vac-204-1', 1, 0, 0),
  (2081, 2081, 7, 5, 3, 1, 9, 20260510, NULL, NULL, NULL, 'vac-208-1', 1, 1, 0),
  (2121, 2121, 7, 5, 3, 3, 9, 20260410, 1, 1, 'L-HPV1',  'vac-212-1', 1, 0, 0),
  (2991, 2991, 7, 5, 3, 1, 9, 20260831, 1, 1, 'L-CUT',   'vac-cut',   1, 0, 0);

-- 12. Atendimento odontológico da gestante 204 (C3-K)
INSERT INTO tb_fat_atendimento_odonto (
  co_seq_fat_atd_odnt, co_dim_tempo, nu_uuid_ficha, nu_atendimento,
  co_dim_equipe_1, co_dim_unidade_saude_1, co_dim_profissional_1, co_dim_cbo_1,
  co_dim_tipo_ficha, co_fat_cidadao_pec, dt_nascimento, nu_cpf_cidadao, nu_cns,
  co_dim_tipo_consulta, st_conduta_tratamento_concluid
) VALUES
  (2041, 20260310, 'odo-204-1', 1, 5, 7, 5, 7, 2, 204, '1995-02-15', '99000020409', '700000009920409', 1, 1);

-- 13. Permissões SELECT finais em TODAS as tabelas (obrigatório após novas tabelas!)
-- Agenda e malha migradas: somente registros sintéticos, sem escrita da aplicação no PEC.
ALTER TABLE tb_dim_municipio ADD COLUMN co_ibge text;
UPDATE tb_dim_municipio SET co_ibge = '2902906' WHERE co_seq_dim_municipio = 1;
CREATE TABLE tb_localidade (co_localidade int PRIMARY KEY, co_ibge text);
INSERT INTO tb_localidade VALUES (1, '2902906');
INSERT INTO tb_prof (co_seq_prof, no_civil_profissional) VALUES (501, 'ACS sintética');
INSERT INTO tb_cbo (co_cbo, co_cbo_2002) VALUES (501, '515105');
INSERT INTO tb_ator_papel VALUES (501, 501, 1, 'LOTACAO');
INSERT INTO tb_lotacao VALUES (501, 501, 501, 1, 1, NULL);
CREATE TABLE tb_cidadao_nucleo_familiar (co_cidadao bigint, co_familia bigint, nu_cnes text, nu_ine text, st_mudou_se int);
CREATE TABLE tb_familia (co_seq_familia bigint PRIMARY KEY, nu_cnes text, nu_ine text,
  st_familia_ainda_reside int, st_domicilio_ativo int, co_cds_domicilio bigint);
CREATE TABLE tb_cds_domicilio (co_seq_cds_domicilio bigint PRIMARY KEY, nu_cnes text, nu_ine text, st_ativo int, st_fora_area int);
INSERT INTO tb_cidadao_nucleo_familiar VALUES (1, 1, '9900001', '9900000001', 0);
INSERT INTO tb_familia VALUES (1, '9900001', '9900000001', 1, 1, 1);
INSERT INTO tb_cds_domicilio VALUES (1, '9900001', '9900000001', 1, 0);
CREATE TABLE tb_agendamento_visita_imovel (dt_visita_marcada date, co_domicilio bigint, co_profissional bigint);
INSERT INTO tb_agendamento_visita_imovel VALUES (DATE '2026-12-12', 1, 501);
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sus_analytics_web_anton254;
