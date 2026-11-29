import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { feedbackViews, type FeedbackAttendanceHistory, type FeedbackReadId, type FeedbackResult } from "@shared/feedback-consultas";
import { pecTeamScopeSchema } from "@shared/pec-scope";
import { acsDateKey, acsMicroareaSql, acsToday } from "./acs-visits";
import { currentCohort, factIdentity, pecDay } from "./territory-cohort";
import { queryPEC } from "./pec-db";
import { requireActiveTeam } from "./pec-directory";

const search = z.string().trim().max(90).optional();
export const feedbackQuerySchema = pecTeamScopeSchema.extend({
  start:z.iso.date(),end:z.iso.date(), search,
  worker:search,service:search,vaccine:search,area:z.string().regex(/^(?:\d{2}|unknown)$/).optional(),
  audience:z.enum(["all","children","older"]).default("all"),
  attendance:z.string().regex(/^[1-9]\d{0,17}$/).optional(),
  condition:z.enum(["all","gestante","hipertensao","diabetes","asma","acamado","domiciliado","no_condition_marked","ci_missing"]).default("all"),
  sort:z.string().regex(/^[a-z][a-z0-9_]{0,20}$/).optional(), descending:z.boolean().default(false),
  page:z.number().int().min(1).max(500).default(1),
  minAge:z.number().int().min(0).max(130).optional(), maxAge:z.number().int().min(0).max(130).optional(),
}).strict().refine(input => {
  const days = (Date.parse(input.end) - Date.parse(input.start)) / 86400000;
  return days >= 0 && days < 93 && input.start >= "2013-01-01" && (input.minAge ?? 0) <= (input.maxAge ?? 130);
});
type Input = z.infer<typeof feedbackQuerySchema>;
const pageSize = 30;

const params = `params AS (SELECT $1::text AS cnes,$2::text AS ine,$3::text AS search,$4::text AS area,
  $5::date AS start_at,$6::date AS end_at,$7::text AS worker,$8::text AS condition,
  $11::int AS start_key,$12::int AS end_key,$13::int AS min_age,$14::int AS max_age,
  $15::text AS service,$16::text AS vaccine,$17::text AS audience,$18::bigint AS attendance)`;
const unitTeam = `teams AS (
  SELECT e.co_seq_equipe AS team_id, u.co_seq_unidade_saude AS unit_id,
    u.nu_cnes AS cnes,e.nu_ine AS ine,u.no_unidade_saude AS unidade,e.no_equipe AS equipe,
    k.no_tipo_equipe AS tipo,u.co_localidade_endereco AS locality,u.tp_unidade_saude AS unit_type
  FROM params x JOIN public.tb_unidade_saude u ON u.nu_cnes=x.cnes AND u.st_ativo=1
  JOIN public.tb_equipe e ON e.co_unidade_saude=u.co_seq_unidade_saude AND e.nu_ine=x.ine AND e.st_ativo=1
  LEFT JOIN public.tb_tipo_equipe k ON k.co_seq_tipo_equipe=e.tp_equipe
)`;
const nameSearch = (column: string) => `(x.search IS NULL OR strpos(lower(coalesce(${column},'')),lower(x.search))>0)`;
const fieldArea = (column: string) => `(x.area IS NULL OR ${column}=x.area)`;
const clinicalStaffName = `coalesce(nullif(btrim(w.no_social_profissional),''),nullif(btrim(w.no_civil_profissional),''))`;
const personFields = `p.name AS nome,p.birth::text AS nascimento,p.mother AS mae`;
const dimensionScope = (suffix: string) => `
  JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=f.co_dim_unidade_saude${suffix} AND u.nu_cnes=x.cnes
  JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=f.co_dim_equipe${suffix} AND e.nu_ine=x.ine`;

const activityModels = [
  { table:"tb_fat_atendimento_individual", suffix:"_1",forms:"('4','9')", filter:"" },
  { table:"tb_fat_atendimento_odonto",suffix:"_1",forms:"('5','9')", filter:"" },
  { table:"tb_fat_proced_atend",suffix:"",forms:"('7','9')",filter:"" },
  { table:"tb_fat_vacinacao",suffix:"",forms:"('14','9')",filter:"" },
  { table:"tb_fat_visita_domiciliar",suffix:"",forms:"('8','9')",filter:`
    AND EXISTS (SELECT 1 FROM public.tb_dim_desfecho_visita status
      WHERE status.co_seq_dim_desfecho_visita=f.co_dim_desfecho_visita AND status.nu_identificador='1')` },
] as const;

const rosters = `FROM params x JOIN teams s ON true
  JOIN public.tb_lotacao l ON l.co_unidade_saude=s.unit_id AND l.co_equipe=s.team_id
  JOIN public.tb_prof w ON w.co_seq_prof=l.co_prof`;

const ciBase = `SELECT f.co_dim_tempo AS day,
    CASE WHEN f.st_responsavel_familiar=1 THEN f.co_fat_cidadao_pec ELSE f.co_fat_cidadao_pec_responsvl END AS family`;
const ciFields = `, f.st_gestante, f.st_hipertensao_arterial, f.st_diabete, f.st_doenca_respira_asma,
    f.st_acamado, f.st_domiciliado, f.st_alimentos_acab_sem_dinheiro AS first_answer, f.st_comeu_que_tinha_dnheir_acab AS second_answer`;
const ciLookup = (fields = "") => `
  LEFT JOIN LATERAL (
    ${ciBase}${fields}
    FROM public.tb_fat_cad_individual f
    JOIN public.tb_fat_cidadao_pec person ON person.co_seq_fat_cidadao_pec=f.co_fat_cidadao_pec AND person.co_cidadao=p.citizen
    ${dimensionScope("")}
    JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha AND k.nu_identificador='2'
    WHERE f.nu_uuid_ficha=p.ci AND f.st_recusa_cadastro=0 AND f.co_dim_tempo<=x.end_key AND f.co_dim_tempo_validade>=x.end_key
    ORDER BY f.co_dim_tempo DESC,f.co_seq_fat_cad_individual DESC LIMIT 1
  ) ci ON true`;

const cdtLookup = `
  LEFT JOIN LATERAL (
    SELECT d.co_dim_tempo AS day,d.co_seq_fat_cad_domiciliar AS residence,d.nu_latitude AS lat,d.nu_longitude AS lon
    FROM public.tb_fat_cad_dom_familia f JOIN public.tb_fat_cad_domiciliar d ON d.co_seq_fat_cad_domiciliar=f.co_fat_cad_domiciliar
    JOIN public.tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=d.co_dim_unidade_saude AND u.nu_cnes=x.cnes
    JOIN public.tb_dim_equipe e ON e.co_seq_dim_equipe=d.co_dim_equipe AND e.nu_ine=x.ine
    JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=d.co_dim_tipo_ficha AND k.nu_identificador='3'
    WHERE f.co_fat_cidadao_pec=ci.family AND f.st_recusa_cadastro=0 AND d.st_recusa_cadastro=0 AND f.st_mudou=0
      AND f.co_dim_tempo<=x.end_key AND f.co_dim_tempo_validade>=x.end_key
      AND d.co_dim_tempo<=x.end_key AND d.co_dim_tempo_validade>=x.end_key
    ORDER BY d.co_dim_tempo DESC,d.co_seq_fat_cad_domiciliar DESC LIMIT 1
  ) cdt ON true`;

const attendanceEvents = `${params},${unitTeam},${currentCohort}, timeline AS (
  SELECT a.co_seq_atend AS event_id,${personFields},
    to_char(a.dt_inicio,'YYYY-MM-DD HH24:MI') AS data,s.cnes,p.citizen,
    (count(*) OVER (PARTITION BY p.citizen)-1)::int AS total,
    row_number() OVER (PARTITION BY p.citizen ORDER BY a.dt_inicio DESC,a.co_seq_atend DESC) AS sequence
  FROM params x JOIN teams s ON true
  JOIN public.tb_atend a ON a.co_unidade_saude=s.unit_id AND a.co_equipe=s.team_id
    AND a.dt_inicio>=x.start_at::timestamp AND a.dt_inicio<(x.end_at+1)::timestamp
  JOIN public.tb_status_atend status ON status.co_status_atend=a.st_atend AND status.no_identificador='ATENDIMENTO_REALIZADO'
  JOIN public.tb_prontuario m ON m.co_seq_prontuario=a.co_prontuario
  JOIN population p ON p.citizen=m.co_cidadao
  WHERE ${nameSearch("p.name")}
)`;

function vaccinations(influenza: boolean) {
  return `${params},${currentCohort},${factIdentity("population")}, doses AS (
    SELECT f.co_seq_fat_vacinacao_vacina AS event_id,fp.citizen,i.no_imunobiologico AS imunizante,
      d.no_dose_imunobiologico AS dose,f.co_dim_tempo_vacina_aplicada AS applied,
      nullif(btrim(w.no_profissional),'') AS worker,f.st_registro_anterior,f.st_aplicado_exterior
    FROM params x JOIN public.tb_fat_vacinacao_vacina f ON f.co_dim_tempo_vacina_aplicada BETWEEN x.start_key AND x.end_key
    ${dimensionScope("")}
    JOIN public.tb_fat_vacinacao v ON v.co_seq_fat_vacinacao=f.co_fat_vacinacao
    JOIN fact_people fp ON fp.fact=v.co_fat_cidadao_pec
    JOIN public.tb_dim_imunobiologico i ON i.co_seq_dim_imunobiologico=f.co_dim_imunobiologico AND i.st_registro_valido=1
    LEFT JOIN public.tb_dim_dose_imunobiologico d ON d.co_seq_dim_dose_imunobiologico=f.co_dim_dose_imunobiologico
    LEFT JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=f.co_dim_profissional AND w.st_registro_valido=1
    WHERE ${influenza ? "i.nu_identificador='33'" : "(x.vaccine IS NULL OR strpos(lower(concat_ws(' ',i.no_imunobiologico,i.sg_imunobiologico,d.no_dose_imunobiologico)),lower(x.vaccine))>0)"}
      AND (x.worker IS NULL OR strpos(lower(coalesce(w.no_profissional,'')),lower(x.worker))>0)
  )`;
}

function benefitBeneficiaries(pregnancy: boolean) {
  return `${params},${unitTeam},${currentCohort}, term AS (
    SELECT to_char(x.end_at,'YYYY')||CASE WHEN extract(month FROM x.end_at)<=6 THEN '01' ELSE '02' END AS code,
      to_char(make_date(extract(year FROM x.end_at)::int,CASE WHEN extract(month FROM x.end_at)<=6 THEN 1 ELSE 7 END,1),'YYYYMMDD')::int AS start_key
    FROM params x
  ), files AS (
    SELECT i.co_seq_importaca_bolsa_familia AS id
    FROM teams s JOIN public.tb_importacao_bolsa_familia i ON i.co_localidade=s.locality
    JOIN term t ON i.ds_vigencia=t.code
    WHERE i.st_importacao='FINALIZADO'
  ), selected AS (
    SELECT p.* FROM params x JOIN population p ON true JOIN public.tb_cidadao c ON c.co_seq_cidadao=p.citizen
    ${pregnancy ? ciLookup(ciFields) : ""}
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND ${pregnancy ? "ci.st_gestante=1" : `((p.birth>x.end_at-interval '7 years' AND p.birth<=x.end_at)
        OR (c.no_sexo='FEMININO' AND p.birth<=x.end_at-interval '14 years' AND p.birth>x.end_at-interval '45 years'))`}
      AND EXISTS (
        SELECT 1 FROM term t
        CROSS JOIN LATERAL (VALUES ('CPF',c.nu_cpf),('CNS',c.nu_cns),('NIS',c.nu_nis_pis_pasep)) AS doc(kind,number)
        JOIN public.tb_cidadao_bolsa_familia b ON b.ds_vigencia=t.code AND b.tp_documento=doc.kind AND b.nu_documento=doc.number
        JOIN files f ON f.id=b.co_importacao_bolsa_familia
        WHERE doc.number ~ '^[0-9]{11}([0-9]{4})?$'
          AND NOT EXISTS (SELECT 1 FROM public.tb_cidadao duplicate
            WHERE duplicate.co_seq_cidadao<>p.citizen AND duplicate.st_ativo=1 AND duplicate.st_ativo_para_exibicao=1
              AND ((doc.kind='CPF' AND duplicate.nu_cpf=doc.number) OR (doc.kind='CNS' AND duplicate.nu_cns=doc.number)
                OR (doc.kind='NIS' AND duplicate.nu_nis_pis_pasep=doc.number)))
      )
  ), ${factIdentity("selected")}, raw AS (
    SELECT p.citizen::text AS id,${personFields},'Sem retorno oficial'::text AS acompanhado,
      m.peso,m.altura,
      CASE WHEN m.day IS NOT NULL THEN 'Medição de '||${pecDay("m.day")} ELSE 'Nenhuma medida registrada pela equipe na vigência até a competência selecionada' END AS detail
    FROM params x CROSS JOIN term t JOIN selected p ON true
    LEFT JOIN LATERAL (
      SELECT f.co_dim_tempo AS day,
        CASE WHEN f.nu_peso>0 AND f.nu_peso<'Infinity'::float THEN f.nu_peso END AS peso,
        CASE WHEN f.nu_altura>0 AND f.nu_altura<'Infinity'::float THEN f.nu_altura END AS altura
      FROM fact_people fp
      JOIN public.tb_fat_atendimento_individual f ON f.co_fat_cidadao_pec=fp.fact AND f.co_dim_tempo BETWEEN t.start_key AND x.end_key
      ${dimensionScope("_1")}
      JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha AND k.nu_identificador IN ('4','9')
      WHERE fp.citizen=p.citizen AND ((f.nu_peso>0 AND f.nu_peso<'Infinity'::float) OR (f.nu_altura>0 AND f.nu_altura<'Infinity'::float))
      ORDER BY f.co_dim_tempo DESC,f.co_seq_fat_atd_ind DESC LIMIT 1
    ) m ON true
  )`;
}

const queries: Record<FeedbackReadId,string> = {
  atendimentos:`${params}, events AS (
    ${activityModels.map(({table,suffix,forms,filter})=>`
      SELECT coalesce(nullif(btrim(w.nu_cns),''),'dim:'||w.co_seq_dim_profissional::text) AS worker,
        nullif(btrim(w.no_profissional),'') AS nome,c.nu_cbo AS cbo, t.nu_identificador AS shift
      FROM params x JOIN public.${table} f ON f.co_dim_tempo BETWEEN x.start_key AND x.end_key
      ${dimensionScope(suffix)}
      JOIN public.tb_dim_tipo_ficha k ON k.co_seq_dim_tipo_ficha=f.co_dim_tipo_ficha AND k.nu_identificador IN ${forms}
      JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=f.co_dim_profissional${suffix} AND w.st_registro_valido=1
      LEFT JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=f.co_dim_cbo${suffix}
      LEFT JOIN public.tb_dim_turno t ON t.co_seq_dim_turno=f.co_dim_turno
      WHERE true ${filter}`).join("\nUNION ALL\n")}
  ), grouped AS (
    SELECT row_number() OVER (ORDER BY worker,cbo)::text AS id,min(nome) AS nome,cbo,
      count(*) FILTER (WHERE shift='1')::int AS manha,count(*) FILTER (WHERE shift='2')::int AS tarde,
      count(*) FILTER (WHERE shift='3')::int AS noite,count(*) FILTER (WHERE shift IS NULL OR shift NOT IN ('1','2','3'))::int AS semturno,
      count(*)::int AS total FROM events GROUP BY worker,cbo
  ), raw AS (SELECT g.* FROM grouped g CROSS JOIN params x WHERE ${nameSearch("g.nome")})`,

  agenda:`${params},${unitTeam},${currentCohort}, raw AS (
    SELECT a.co_seq_agendado::text AS id,${personFields},${clinicalStaffName} AS profissional,
      to_char(a.dt_agendado,'YYYY-MM-DD') || coalesce(' '||to_char(a.hr_inicial_agendado,'HH24:MI'),'') AS data,
      st.no_situacao_agendado AS detail
    ${rosters}
    JOIN public.tb_agendado a ON a.co_lotacao_agendada=l.co_ator_papel
      AND a.dt_agendado>=x.start_at::timestamp AND a.dt_agendado<(x.end_at+1)::timestamp
    JOIN public.tb_situacao_agendado st ON st.co_situacao_agendado=a.st_agendado AND st.no_identificador<>'EXCLUIDO'
    JOIN public.tb_prontuario m ON m.co_seq_prontuario=a.co_prontuario
    JOIN population p ON p.citizen=m.co_cidadao
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND (x.worker IS NULL OR strpos(lower(coalesce(${clinicalStaffName},'')),lower(x.worker))>0)
  )`,

  "atendimentos-pessoa":`${attendanceEvents}, raw AS (
    SELECT event_id::text AS id,nome,nascimento,mae,data,cnes,total FROM timeline WHERE sequence=1
  )`,

  condicoes:`${params},${currentCohort}, raw AS (
    SELECT p.citizen::text AS id,${personFields},p.area,
      CASE
        WHEN ci.day IS NULL THEN 'Sem Cadastro Individual (condição indeterminada)'
        ELSE coalesce(
          nullif(concat_ws(', ',
            CASE WHEN ci.st_gestante=1 THEN 'Gestação' END,
            CASE WHEN ci.st_hipertensao_arterial=1 THEN 'Hipertensão arterial' END,
            CASE WHEN ci.st_diabete=1 THEN 'Diabetes' END,
            CASE WHEN ci.st_doenca_respira_asma=1 THEN 'Asma' END,
            CASE WHEN ci.st_acamado=1 THEN 'Pessoa acamada' END,
            CASE WHEN ci.st_domiciliado=1 THEN 'Pessoa domiciliada' END), ''),
          'CI presente · nenhuma condição marcada'
        )
      END AS condicao,
      CASE
        WHEN ci.day IS NULL THEN 'CI ausente na base local'
        WHEN coalesce(ci.st_gestante,0)=1 OR coalesce(ci.st_hipertensao_arterial,0)=1
          OR coalesce(ci.st_diabete,0)=1 OR coalesce(ci.st_doenca_respira_asma,0)=1
          OR coalesce(ci.st_acamado,0)=1 OR coalesce(ci.st_domiciliado,0)=1 THEN 'Com condição marcada'
        ELSE 'CI sem condição marcada'
      END AS ci_status,
      CASE WHEN ci.day IS NOT NULL THEN 'CI de '||${pecDay("ci.day")} ELSE 'Sem Cadastro Individual válido até a competência' END AS detail
    FROM params x JOIN population p ON true ${ciLookup(ciFields)}
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND CASE x.condition
        WHEN 'gestante' THEN ci.st_gestante=1
        WHEN 'hipertensao' THEN ci.st_hipertensao_arterial=1
        WHEN 'diabetes' THEN ci.st_diabete=1
        WHEN 'asma' THEN ci.st_doenca_respira_asma=1
        WHEN 'acamado' THEN ci.st_acamado=1
        WHEN 'domiciliado' THEN ci.st_domiciliado=1
        WHEN 'ci_missing' THEN ci.day IS NULL
        WHEN 'no_condition_marked' THEN ci.day IS NOT NULL
          AND coalesce(ci.st_gestante,0)=0 AND coalesce(ci.st_hipertensao_arterial,0)=0
          AND coalesce(ci.st_diabete,0)=0 AND coalesce(ci.st_doenca_respira_asma,0)=0
          AND coalesce(ci.st_acamado,0)=0 AND coalesce(ci.st_domiciliado,0)=0
        ELSE true END
  )`,

  "cadastro-individual":`${params},${currentCohort}, raw AS (
    SELECT p.citizen::text AS id,${personFields},${pecDay("ci.day")} AS ci,${pecDay("cdt.day")} AS cdt,
      CASE WHEN p.area<>'unknown' THEN 'Microárea atual '||p.area END AS detail,
      cdt.residence,cdt.lat,cdt.lon,
      coalesce(ci.day>=to_char(date_trunc('month',x.end_at)-interval '23 months','YYYYMMDD')::int,false) AS current_ci,
      coalesce(cdt.day>=to_char(date_trunc('month',x.end_at)-interval '23 months','YYYYMMDD')::int,false) AS current_cdt
    FROM params x JOIN population p ON true ${ciLookup()} ${cdtLookup}
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND (x.min_age IS NULL OR extract(year FROM age(x.end_at,p.birth))>=x.min_age)
      AND (x.max_age IS NULL OR extract(year FROM age(x.end_at,p.birth))<=x.max_age)
  )`,

  estabelecimentos:`${params}, raw AS (
    SELECT e.co_seq_equipe::text AS id,u.nu_cnes AS cnes,u.no_unidade_saude AS unidade,e.nu_ine AS ine,
      e.no_equipe AS equipe,k.no_tipo_equipe AS tipo,
      concat_ws(' · ',t.no_tipo_unidade_saude,'Serviços: '||coalesce(services.names,'nenhum serviço vinculado')) AS detail
    FROM params x JOIN public.tb_unidade_saude u ON u.nu_cnes=x.cnes AND u.st_ativo=1
    JOIN public.tb_equipe e ON e.co_unidade_saude=u.co_seq_unidade_saude AND e.st_ativo=1
    LEFT JOIN public.tb_tipo_equipe k ON k.co_seq_tipo_equipe=e.tp_equipe
    LEFT JOIN public.tb_tipo_unidade_saude t ON t.co_seq_tipo_unidade_saude=u.tp_unidade_saude
    LEFT JOIN LATERAL (
      SELECT string_agg(DISTINCT ts.no_tipo_servico,', ' ORDER BY ts.no_tipo_servico) AS names,
        bool_or(strpos(lower(ts.no_tipo_servico),lower(x.service))>0) AS matched
      FROM public.rl_unidade_saude_tipo_servico relation
      JOIN public.tb_tipo_servico ts ON ts.co_seq_tipo_servico=relation.tp_servico
      WHERE relation.co_ator_papel=u.co_seq_unidade_saude
    ) services ON true
    WHERE ${nameSearch("concat_ws(' ',u.nu_cnes,u.no_unidade_saude,e.nu_ine,e.no_equipe,k.no_tipo_equipe)")}
      AND (x.service IS NULL OR services.matched)
  )`,

  "microareas-distritos":`${params},${unitTeam},${currentCohort}, areas AS (
    SELECT area,count(*)::int AS people FROM population GROUP BY area
  ), agents AS (
    SELECT ${acsMicroareaSql("f.nu_micro_area")} AS area,
      string_agg(DISTINCT w.no_profissional,', ' ORDER BY w.no_profissional) AS names,
      bool_or(strpos(lower(w.no_profissional),lower(x.worker))>0) AS matched
    FROM params x JOIN public.tb_fat_visita_domiciliar f ON f.co_dim_tempo BETWEEN x.start_key AND x.end_key
    ${dimensionScope("")}
    JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=f.co_dim_cbo AND c.nu_cbo IN ('515105','322255')
    JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=f.co_dim_profissional AND w.st_registro_valido=1
    JOIN public.tb_dim_desfecho_visita o ON o.co_seq_dim_desfecho_visita=f.co_dim_desfecho_visita AND o.nu_identificador='1'
    GROUP BY 1
  ), raw AS (
    SELECT a.area AS id,s.cnes,s.unidade,s.ine,s.equipe,a.area,agents.names AS agente,a.people AS pessoas,
      'Consultar pessoas'::text AS acoes
    FROM params x JOIN teams s ON true JOIN areas a ON true LEFT JOIN agents ON agents.area=a.area
    WHERE ${fieldArea("a.area")} AND ${nameSearch("concat_ws(' ',s.cnes,s.unidade,s.ine,s.equipe)")}
      AND (x.worker IS NULL OR agents.matched)
  )`,

  lotacoes:`${params},${unitTeam}, raw AS (
    SELECT (w.co_seq_prof::text||':'||c.co_cbo::text) AS id,${clinicalStaffName} AS nome,
      nullif(btrim(w.nu_cns),'') AS cns,nullif(btrim(w.nu_cpf),'') AS cpf,
      concat_ws(' · ',c.co_cbo_2002,c.no_cbo) AS cbo,s.equipe AS detail
    ${rosters}
    JOIN public.tb_ator_papel actor ON actor.co_seq_ator_papel=l.co_ator_papel AND actor.st_ativo=1
    JOIN public.tb_cbo c ON c.co_cbo=l.co_cbo
    WHERE (l.dt_desativacao_lotacao IS NULL OR l.dt_desativacao_lotacao::date>current_date)
      AND ${nameSearch("concat_ws(' '," + clinicalStaffName + ",c.co_cbo_2002,c.no_cbo)")}
    GROUP BY w.co_seq_prof,w.no_social_profissional,w.no_civil_profissional,w.nu_cns,w.nu_cpf,c.co_cbo,c.co_cbo_2002,c.no_cbo,s.equipe
  )`,

  escolas:`${params},${unitTeam}, raw AS (
    SELECT i.co_inep::text AS id,i.ds_inep AS inep,i.no_estabelecimento AS nome,
      NULL::text AS equipe,'Consultar PSE'::text AS acoes
    FROM params x JOIN teams s ON true JOIN public.tb_inep i ON i.co_localidade=s.locality
    WHERE i.ds_inep ~ '^[0-9]{8}$' AND ${nameSearch("concat_ws(' ',i.ds_inep,i.no_estabelecimento)")}
  )`,

  pse:`${params},${unitTeam}, activity AS (
    SELECT a.co_seq_atividade_coletiva AS id,i.ds_inep AS inep,i.no_estabelecimento AS nome,s.equipe
    FROM params x JOIN teams s ON true JOIN public.tb_lotacao l ON l.co_unidade_saude=s.unit_id AND l.co_equipe=s.team_id
    JOIN public.tb_atividade_coletiva a ON a.co_lotacao_responsavel=l.co_ator_papel
      AND a.dt_atividade_coletiva>=x.start_at::timestamp AND a.dt_atividade_coletiva<(x.end_at+1)::timestamp
    JOIN public.tb_inep i ON i.co_inep=a.co_inep AND i.ds_inep ~ '^[0-9]{8}$'
    WHERE (a.st_pse_educacao=1 OR a.st_pse_saude=1) AND ${nameSearch("concat_ws(' ',i.ds_inep,i.no_estabelecimento)")}
  ), actions AS (
    SELECT a.id,t.no_identificador AS code FROM activity a
    JOIN public.rl_ativ_col_tema_saude r ON r.co_atividade_coletiva=a.id
    JOIN public.tb_tema_saude t ON t.co_tema_saude=r.co_tema_saude
    UNION
    SELECT a.id,t.no_identificador AS code FROM activity a
    JOIN public.rl_ativ_col_pratica_saude r ON r.co_atividade_coletiva=a.id
    JOIN public.tb_pratica_saude t ON t.co_pratica_saude=r.co_pratica_saude
  ), raw AS (
    SELECT a.inep AS id,a.inep,a.nome,a.equipe,
      count(*) FILTER (WHERE x.code='ALIMENTACAO_SAUDAVEL')::int AS a03,
      count(*) FILTER (WHERE x.code='PREVENCAO_DA_VIOLENCIA_E_PROMOCAO_DA_CULTURA_DA_PAZ')::int AS a09,
      count(*) FILTER (WHERE x.code='VERIFICACAO_DA_SITUACAO_VACINAL')::int AS a12,
      count(*) FILTER (WHERE x.code='SAUDE_MENTAL')::int AS a13,
      count(*) FILTER (WHERE x.code='SAUDE_SEXUAL_E_REPRODUTIVA')::int AS a14,
      count(DISTINCT a.id)::text||' atividades marcadas como PSE' AS detail
    FROM activity a LEFT JOIN actions x USING (id) GROUP BY a.inep,a.nome,a.equipe
  )`,

  "envio-app":`${params},${unitTeam}, last_visits AS (
    SELECT DISTINCT ON (worker,area)
      coalesce(nullif(btrim(w.nu_cns),''),'dim:'||w.co_seq_dim_profissional::text) AS worker,
      ${acsMicroareaSql("f.nu_micro_area")} AS area,f.co_seq_fat_visita_domiciliar AS id,
      w.no_profissional AS nome,s.unidade,s.equipe,m.no_municipio AS municipio,
      ${pecDay("f.co_dim_tempo")} AS data
    FROM params x JOIN teams s ON true
    JOIN public.tb_fat_visita_domiciliar f ON f.co_dim_tempo BETWEEN x.start_key AND x.end_key
    ${dimensionScope("")}
    JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=f.co_dim_cbo AND c.nu_cbo IN ('515105','322255')
    JOIN public.tb_dim_profissional w ON w.co_seq_dim_profissional=f.co_dim_profissional AND w.st_registro_valido=1
    LEFT JOIN public.tb_dim_municipio m ON m.co_seq_dim_municipio=f.co_dim_municipio
    WHERE ${nameSearch("w.no_profissional")}
    ORDER BY worker,area,f.co_dim_tempo DESC,f.co_seq_fat_visita_domiciliar DESC
  ), raw AS (SELECT id::text,nome,unidade,data,area,equipe,municipio FROM last_visits)`,

  procedimentos:`${params}, items AS (
    SELECT p.co_proced AS codigo,p.ds_proced AS nome,c.nu_cbo AS cbo,1::int AS quantity
    FROM params x JOIN public.tb_fat_proced_atend_proced f ON f.co_dim_tempo BETWEEN x.start_key AND x.end_key
    ${dimensionScope("")}
    JOIN public.tb_dim_procedimento p ON p.co_seq_dim_procedimento=f.co_dim_procedimento
    LEFT JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=f.co_dim_cbo
    WHERE p.co_proced ~ '^[0-9]{10}$'
    UNION ALL
    SELECT p.co_proced,p.ds_proced,c.nu_cbo,f.qt_procedimentos
    FROM params x JOIN public.tb_fat_atend_odonto_proced f ON f.co_dim_tempo BETWEEN x.start_key AND x.end_key
    ${dimensionScope("_1")}
    JOIN public.tb_dim_procedimento p ON p.co_seq_dim_procedimento=f.co_dim_procedimento
    LEFT JOIN public.tb_dim_cbo c ON c.co_seq_dim_cbo=f.co_dim_cbo_1
    WHERE p.co_proced ~ '^[0-9]{10}$' AND f.qt_procedimentos>0
  ), raw AS (
    SELECT concat_ws(':',i.codigo,i.cbo) AS id,i.codigo,max(i.nome) AS nome,i.cbo,sum(i.quantity)::int AS total
    FROM items i CROSS JOIN params x WHERE ${nameSearch("concat_ws(' ',i.codigo,i.nome,i.cbo)")}
    GROUP BY i.codigo,i.cbo
  )`,

  tria:`${params},${currentCohort}, members AS (
    SELECT family.co_cidadao AS leader,
      (r.first_answer IN (0,1) AND r.second_answer IN (0,1) AND p.birth<=(to_date(r.day::text,'YYYYMMDD')-interval '18 years')) AS evaluated,
      (r.first_answer=1 AND r.second_answer=1 AND p.birth<=(to_date(r.day::text,'YYYYMMDD')-interval '18 years')) AS positive
    FROM params x JOIN population p ON true ${ciLookup(ciFields).replace(") ci ON true", ") r ON true")}
    JOIN public.tb_fat_cidadao_pec family ON family.co_seq_fat_cidadao_pec=r.family
    WHERE r.day IS NOT NULL
  ), overview AS (
    SELECT leader,count(*) FILTER (WHERE evaluated)::int AS avaliados,count(*) FILTER (WHERE positive)::int AS necessidade
    FROM members GROUP BY leader
  ), raw AS (
    SELECT p.citizen::text AS id,p.name AS nome,p.birth::text AS nascimento,p.area,
      CASE WHEN o.avaliados=0 THEN 'Sem triagem completa' WHEN o.necessidade>0 THEN 'Risco identificado'
        ELSE 'Sem indicação de risco moderado ou grave' END AS tria,o.avaliados,o.necessidade
    FROM params x JOIN overview o ON true JOIN population p ON p.citizen=o.leader
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
  )`,
  aedes:`${params},${currentCohort},${factIdentity("population")}, last_visit AS (
    SELECT DISTINCT ON (p.citizen) p.citizen::text AS id,${personFields},p.area,
      'Visita de '||${pecDay("f.co_dim_tempo")}||' · '||concat_ws(', ',
        CASE WHEN f.st_mot_vis_ctrl_ambnte_vetor=1 THEN 'Controle ambiental ou vetorial' END,
        CASE WHEN f.st_ctrl_amb_vet_acao_educativa=1 THEN 'Ação educativa' END,
        CASE WHEN f.st_ctrl_amb_vet_imovel_foco=1 THEN 'Imóvel com foco' END,
        CASE WHEN f.st_ctrl_amb_vet_acao_mecanica=1 THEN 'Ação mecânica' END,
        CASE WHEN f.st_ctrl_amb_vet_tratamnt_focal=1 THEN 'Tratamento focal' END) AS detail
    FROM params x JOIN population p ON true JOIN fact_people fp ON fp.citizen=p.citizen
    JOIN public.tb_fat_visita_domiciliar f ON f.co_fat_cidadao_pec=fp.fact AND f.co_dim_tempo BETWEEN x.start_key AND x.end_key
    ${dimensionScope("")}
    JOIN public.tb_dim_desfecho_visita o ON o.co_seq_dim_desfecho_visita=f.co_dim_desfecho_visita AND o.nu_identificador='1'
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND (f.st_mot_vis_ctrl_ambnte_vetor=1 OR f.st_ctrl_amb_vet_acao_educativa=1 OR f.st_ctrl_amb_vet_imovel_foco=1
        OR f.st_ctrl_amb_vet_acao_mecanica=1 OR f.st_ctrl_amb_vet_tratamnt_focal=1)
    ORDER BY p.citizen,f.co_dim_tempo DESC,f.co_seq_fat_visita_domiciliar DESC
  ), raw AS (SELECT * FROM last_visit)`,

  cardiovascular:`${params},${unitTeam},${currentCohort}, evidence AS (
    SELECT DISTINCT ON (p.citizen) p.citizen::text AS id,${personFields},p.area,r.no_risco AS risco,
      to_char(a.dt_inicio,'YYYY-MM-DD HH24:MI') AS data
    FROM params x JOIN teams s ON true JOIN population p ON true
    JOIN public.tb_prontuario m ON m.co_cidadao=p.citizen
    JOIN public.tb_risco record ON record.co_prontuario=m.co_seq_prontuario
    JOIN public.tb_tipo_risco r ON r.co_tipo_risco=record.co_tipo_risco AND r.no_grupo_tipo_risco='CARDIOVASCULAR'
    JOIN public.tb_risco_evolucao n ON n.co_seq_risco_evolucao=record.co_ultima_evolucao AND n.st_ativo::text IN ('1','true')
    JOIN public.tb_atend_prof worker ON worker.co_seq_atend_prof=n.co_atend_prof AND coalesce(worker.st_cancelado::text,'false') IN ('0','false')
    JOIN public.tb_atend a ON a.co_seq_atend=worker.co_atend AND a.co_prontuario=m.co_seq_prontuario
      AND a.co_unidade_saude=s.unit_id AND a.co_equipe=s.team_id
      AND a.dt_inicio>=x.start_at::timestamp AND a.dt_inicio<(x.end_at+1)::timestamp
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
    ORDER BY p.citizen,a.dt_inicio DESC,n.co_seq_risco_evolucao DESC
  ), raw AS (SELECT * FROM evidence)`,

  "dose-imunizante":`${vaccinations(false)}, raw AS (
    SELECT d.event_id::text AS id,${personFields},p.area,d.imunizante,d.dose,${pecDay("d.applied")} AS data,
      concat_ws(' · ',
        CASE WHEN d.st_aplicado_exterior::text IN ('1','true') THEN 'Aplicação no exterior'
          WHEN d.st_registro_anterior::text IN ('1','true') THEN 'Registro anterior'
          ELSE 'Registro do PEC' END,
        CASE WHEN p.birth<=to_date(d.applied::text,'YYYYMMDD') THEN
          extract(year FROM age(to_date(d.applied::text,'YYYYMMDD'),p.birth))::int||' anos na aplicação' END,
        d.worker) AS detail
    FROM params x JOIN population p ON true JOIN doses d ON d.citizen=p.citizen
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
  )`,

  "campanha-gripe":`${vaccinations(true)}, recent AS (
    SELECT DISTINCT ON (citizen) * FROM doses ORDER BY citizen,applied DESC,event_id DESC
  ), raw AS (
    SELECT p.citizen::text AS id,${personFields},p.area,${pecDay("d.applied")} AS data,
      nullif(concat_ws(' · ',d.dose,d.worker,
        CASE WHEN d.st_registro_anterior::text IN ('1','true') THEN 'Registro anterior' END,
        CASE WHEN d.st_aplicado_exterior::text IN ('1','true') THEN 'Aplicação no exterior' END),'') AS detail
    FROM params x JOIN population p ON true LEFT JOIN recent d ON d.citizen=p.citizen
    WHERE ${nameSearch("p.name")} AND ${fieldArea("p.area")}
      AND (x.worker IS NULL OR d.event_id IS NOT NULL)
      AND CASE x.audience
        WHEN 'children' THEN p.birth>x.end_at-interval '6 years' AND p.birth<=x.end_at-interval '6 months'
        WHEN 'older' THEN p.birth<=x.end_at-interval '60 years' ELSE true END
  )`,
  "pbf-criancas-mulheres":benefitBeneficiaries(false),
  "pbf-gestantes":benefitBeneficiaries(true),
};

export const administrativeReads = new Set<FeedbackReadId>(["estabelecimentos","microareas-distritos","lotacoes","escolas"]);
export const clinicalReads = new Set<FeedbackReadId>(["agenda","atendimentos-pessoa","condicoes","cadastro-individual","tria","aedes","cardiovascular","dose-imunizante","campanha-gripe",
  "pbf-criancas-mulheres","pbf-gestantes"]);

const registrationSummary = `(SELECT json_build_object(
  'population',count(*)::int,
  'individual',count(ci)::int,
  'household',count(cdt)::int,
  'both',count(*) FILTER (WHERE ci IS NOT NULL AND cdt IS NOT NULL)::int,
  'currentIndividual',count(*) FILTER (WHERE current_ci)::int,
  'currentBoth',count(*) FILTER (WHERE current_ci AND current_cdt)::int,
  'locatedHomes',(SELECT count(*)::int FROM homes),
  'cells',(SELECT coalesce(json_agg(cell ORDER BY cell.latitude,cell.longitude),'[]'::json) FROM cells cell)
) FROM raw)`;
const registrationMap = `, homes AS (
  SELECT DISTINCT residence,floor(lat*100)::int AS latitude,floor(lon*100)::int AS longitude
  FROM raw WHERE residence IS NOT NULL AND lat BETWEEN -35 AND 6 AND lon BETWEEN -74 AND -28
), cells AS (
  SELECT latitude,longitude,count(*)::int AS count FROM homes
  GROUP BY latitude,longitude HAVING count(*)>=5 ORDER BY count DESC,latitude,longitude LIMIT 250
)`;

export async function loadFeedbackQuery(view: FeedbackReadId,input: Input,signal?: AbortSignal) {
  if (input.end>acsToday() && view !== "agenda") {
    throw new TRPCError({ code:"BAD_REQUEST",message:"A data final da consulta deve ser hoje ou anterior." });
  }
  if (input.attendance && view!=="atendimentos-pessoa") {
    throw new TRPCError({code:"BAD_REQUEST",message:"O histórico só está disponível em Atendimentos pessoa."});
  }
  await requireActiveTeam(input);
  const values = [input.cnes,input.ine,input.search||null,input.area||null,input.start,input.end,input.worker||null,input.condition,
    pageSize,(input.page-1)*pageSize,acsDateKey(input.start),acsDateKey(input.end),input.minAge??null,input.maxAge??null,
    input.service||null,input.vaccine||null,input.audience,input.attendance??null];
  if (input.attendance) {
    const [history] = await queryPEC<FeedbackAttendanceHistory>(`
      WITH ${attendanceEvents}, selected AS (
        SELECT t.citizen FROM timeline t CROSS JOIN params x WHERE t.event_id=x.attendance AND t.sequence=1
      ), events AS (
        SELECT t.event_id,t.data,t.cnes FROM timeline t JOIN selected s USING(citizen) WHERE t.sequence>1
      ), batch AS (
        SELECT event_id::text AS id,data,cnes FROM events ORDER BY data DESC,event_id DESC LIMIT $9 OFFSET $10
      )
      SELECT (SELECT coalesce(json_agg(batch ORDER BY data DESC,id::bigint DESC),'[]'::json) FROM batch) AS rows,
        (SELECT count(*)::int FROM events) AS total
    `,values,{timeoutMs:10_000,signal});
    return history;
  }
  const columns = feedbackViews[view].columns;
  const sort = columns.find(column=>column.key===input.sort) ?? columns[0];
  const order = `${sort.key} ${input.descending ? "DESC" : "ASC"} NULLS LAST,id`;
  const sum = view === "atendimentos" ? "(SELECT coalesce(sum(total),0)::bigint FROM raw)" : "NULL";
  const registry = view === "cadastro-individual";
  const benefit = view === "pbf-criancas-mulheres" || view === "pbf-gestantes";
  const projection = registry ? "id,nome,nascimento,mae,ci,cdt,detail" : "*";
  const [value] = await queryPEC<FeedbackResult>(`
    WITH ${queries[view]}${registry ? registrationMap : ""}, batch AS (SELECT ${projection} FROM raw ORDER BY ${order} LIMIT $9 OFFSET $10)
    SELECT (SELECT coalesce(json_agg(b ORDER BY ${order}),'[]'::json) FROM batch b) AS rows,
      (SELECT count(*)::int FROM raw) AS total,${sum} AS "totalEvents",${registry ? registrationSummary : "NULL"} AS registration
      ${benefit ? ", (SELECT json_build_object('term',t.code,'available',EXISTS (SELECT 1 FROM files)) FROM term t) AS benefit" : ""}
  `,values, { timeoutMs:10_000,signal });
  return { ...value,totalEvents:value.totalEvents===null ? null : Number(value.totalEvents),page:input.page,pageSize };
}
