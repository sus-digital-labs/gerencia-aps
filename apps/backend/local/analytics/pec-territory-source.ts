import type { PecTeamScope } from "@shared/pec-scope";
import { queryPEC } from "../pec-db";

export const latestDomicileSource = `latest_domicile AS (
  SELECT DISTINCT ON (coalesce(nullif(btrim(f.nu_uuid_ficha_origem),''), btrim(f.nu_uuid_ficha)))
    f.co_seq_fat_cad_domiciliar AS domicile, f.co_dim_unidade_saude, f.co_dim_equipe, f.co_dim_tempo,
    CASE WHEN btrim(f.nu_micro_area) ~ '^[0-9]{2}$' THEN btrim(f.nu_micro_area) END AS area,
    upper(btrim(f.nu_micro_area)) = 'FA' AS outside_area,
    f.nu_latitude AS latitude, f.nu_longitude AS longitude,
    (f.nu_latitude BETWEEN -35 AND 6 AND f.nu_longitude BETWEEN -74 AND -28) IS TRUE AS has_coordinates
  FROM tb_fat_cad_domiciliar f
  JOIN tb_dim_tipo_imovel kind ON kind.co_seq_dim_tipo_imovel = f.co_dim_tipo_imovel AND kind.nu_identificador = '1'
  -- PEC 5.6.1 uses this end of validity for a current domicile form.
  WHERE f.co_dim_tempo_validade = 30001231 AND f.st_ativo = 1 AND f.st_recusa_cadastro = 0
    AND (nullif(btrim(f.nu_uuid_ficha_origem),'') IS NOT NULL OR nullif(btrim(f.nu_uuid_ficha),'') IS NOT NULL)
  ORDER BY coalesce(nullif(btrim(f.nu_uuid_ficha_origem),''), btrim(f.nu_uuid_ficha)),
    f.co_dim_tempo DESC, f.co_seq_fat_cad_domiciliar DESC
)`;

export type TerritoryTeam = PecTeamScope & { ibge: string; municipality: string };

export function listTerritoryTeams() {
  return queryPEC<TerritoryTeam>(`
    SELECT btrim(u.nu_cnes) AS cnes, btrim(e.nu_ine) AS ine, btrim(l.co_ibge) AS ibge,
      min(nullif(btrim(m.no_municipio), '')) AS municipality
    FROM tb_equipe e
    JOIN tb_unidade_saude u ON u.co_seq_unidade_saude = e.co_unidade_saude
    JOIN tb_localidade l ON l.co_localidade = u.co_localidade_endereco
    JOIN tb_dim_municipio m ON btrim(m.co_ibge) = btrim(l.co_ibge)
    WHERE e.st_ativo = 1 AND u.st_ativo = 1
      AND btrim(e.nu_ine) ~ '^[0-9]{10}$' AND btrim(u.nu_cnes) ~ '^[0-9]{7}$' AND btrim(l.co_ibge) ~ '^[0-9]{7}$'
    GROUP BY e.co_seq_equipe, u.nu_cnes, e.nu_ine, l.co_ibge
    HAVING min(nullif(btrim(m.no_municipio), '')) IS NOT NULL
    ORDER BY ibge, cnes, ine`);
}

export type DomicileForReview = PecTeamScope & { area: string | null; lng: number; lat: number; recorded: string };
export type RegistrationCoverage = PecTeamScope & {
  linkedPeople: number;
  recentIndividual: number;
  recentHousehold: number;
  both: number;
  ambiguous: number;
};

export async function loadBoundaryReviewData(scopes: PecTeamScope[], asOf: string) {
  if (!scopes.length) return { domiciles: [], registrations: [] };
  const [row] = await queryPEC<{ domiciles: DomicileForReview[]; registrations: RegistrationCoverage[] }>(`WITH ${latestDomicileSource},
    selected AS (SELECT * FROM unnest($1::text[], $2::text[]) AS scope(cnes,ine)),
    selected_domiciles AS (
      SELECT s.cnes,s.ine,d.*,t.dt_registro AS recorded
      FROM latest_domicile d
      JOIN tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=d.co_dim_unidade_saude
      JOIN tb_dim_equipe e ON e.co_seq_dim_equipe=d.co_dim_equipe
      JOIN selected s ON s.cnes=u.nu_cnes AND s.ine=e.nu_ine
      JOIN tb_dim_tempo t ON t.co_seq_dim_tempo=d.co_dim_tempo
      WHERE d.outside_area IS NOT TRUE AND t.dt_registro<=$3::date
    ),
    roster AS (
      SELECT s.cnes, s.ine, v.co_cidadao AS person,
        CASE WHEN v.st_usar_cadastro_individual=1 THEN v.co_unico_cadastro_individual::text END AS form,
        EXISTS (
          SELECT 1 FROM tb_cidadao_vinculacao_equipe other
          WHERE other.co_cidadao=v.co_cidadao AND other.st_saida_cadastro_obito=0 AND other.st_saida_cadastro_territorio=0
            AND other.nu_cnes IS NOT NULL AND other.nu_ine IS NOT NULL
            AND (other.nu_cnes,other.nu_ine)<>(s.cnes,s.ine)
        ) AS ambiguous_team
      FROM selected s
      JOIN tb_cidadao_vinculacao_equipe v ON v.nu_cnes=s.cnes AND v.nu_ine=s.ine
      JOIN tb_cidadao c ON c.co_seq_cidadao=v.co_cidadao
      WHERE v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0
        AND c.st_ativo=1 AND c.st_ativo_para_exibicao=1 AND c.st_faleceu=0 AND c.st_fora_area=0 AND c.dt_obito IS NULL
    ), canonical AS (
      SELECT r.cnes,r.ine,r.person, bool_or(r.ambiguous_team) AS ambiguous_team,
        count(DISTINCT r.form)>1 AS ambiguous_form, min(r.form) AS form
      FROM roster r GROUP BY r.cnes,r.ine,r.person
    ), individual AS (
      SELECT r.cnes,r.ine,r.person,
        max(day.dt_registro) AS recorded,
        count(DISTINCT head.co_cidadao)>1 AS ambiguous_family,
        CASE WHEN count(DISTINCT head.co_cidadao)=1 THEN min(head.co_cidadao) END AS family_head
      FROM canonical r
      JOIN tb_fat_cad_individual f ON f.nu_uuid_ficha=r.form
      JOIN tb_fat_cidadao_pec citizen ON citizen.co_seq_fat_cidadao_pec=f.co_fat_cidadao_pec AND citizen.co_cidadao=r.person
      JOIN tb_dim_unidade_saude u ON u.co_seq_dim_unidade_saude=f.co_dim_unidade_saude AND u.nu_cnes=r.cnes
      JOIN tb_dim_equipe e ON e.co_seq_dim_equipe=f.co_dim_equipe AND e.nu_ine=r.ine
      JOIN tb_dim_tempo day ON day.co_seq_dim_tempo=f.co_dim_tempo
      LEFT JOIN tb_fat_cidadao_pec head ON head.co_seq_fat_cidadao_pec =
        CASE WHEN f.st_responsavel_familiar=1 THEN f.co_fat_cidadao_pec ELSE f.co_fat_cidadao_pec_responsvl END
      WHERE NOT r.ambiguous_team AND NOT r.ambiguous_form
        AND f.st_recusa_cadastro=0 AND f.st_ficha_inativa=0 AND coalesce(upper(btrim(f.nu_micro_area)), '')<>'FA'
        AND f.co_dim_tempo_validade>=to_char($3::date, 'YYYYMMDD')::bigint
        AND day.dt_registro<=$3::date
      GROUP BY r.cnes,r.ine,r.person
    ), household AS (
      SELECT d.cnes,d.ine,head.co_cidadao AS family_head,
        count(DISTINCT d.domicile)>1 AS ambiguous_domicile,
        max(d.recorded) AS recorded
      FROM selected_domiciles d
      JOIN tb_fat_cad_dom_familia f ON f.co_fat_cad_domiciliar=d.domicile
      JOIN tb_fat_cidadao_pec head ON head.co_seq_fat_cidadao_pec=f.co_fat_cidadao_pec
      WHERE f.st_mudou=0 AND f.st_recusa_cadastro=0 AND f.co_dim_tempo_validade=30001231
        AND coalesce(upper(btrim(f.nu_micro_area)), '')<>'FA'
      GROUP BY d.cnes,d.ine,head.co_cidadao
    ), evidence AS (
      SELECT r.cnes,r.ine,r.person,
        (i.recorded >= $3::date - INTERVAL '24 months') IS TRUE AS recent_individual,
        (NOT h.ambiguous_domicile AND h.recorded >= $3::date - INTERVAL '24 months') IS TRUE AS recent_household,
        coalesce(r.ambiguous_team OR r.ambiguous_form OR i.ambiguous_family OR h.ambiguous_domicile, false) AS ambiguous
      FROM canonical r
      LEFT JOIN individual i USING (cnes,ine,person)
      LEFT JOIN household h ON h.cnes=r.cnes AND h.ine=r.ine AND h.family_head=i.family_head
    ), registrations AS (
      SELECT s.cnes,s.ine,count(e.person)::integer AS "linkedPeople",
        count(*) FILTER (WHERE e.recent_individual)::integer AS "recentIndividual",
        count(*) FILTER (WHERE e.recent_household)::integer AS "recentHousehold",
        count(*) FILTER (WHERE e.recent_individual AND e.recent_household)::integer AS both,
        count(*) FILTER (WHERE e.ambiguous)::integer AS ambiguous
      FROM selected s LEFT JOIN evidence e USING (cnes,ine)
      GROUP BY s.cnes,s.ine
    )
    SELECT coalesce((SELECT json_agg(json_build_object(
        'cnes',d.cnes,'ine',d.ine,'area',d.area,'lng',d.longitude::float8,'lat',d.latitude::float8,'recorded',d.recorded::text
      ) ORDER BY d.cnes,d.ine,d.domicile) FROM selected_domiciles d
      WHERE d.has_coordinates AND d.recorded >= $3::date - INTERVAL '24 months'), '[]'::json) AS domiciles,
      coalesce((SELECT json_agg(r ORDER BY r.cnes,r.ine) FROM registrations r), '[]'::json) AS registrations`,
  [scopes.map(scope => scope.cnes), scopes.map(scope => scope.ine), asOf]);
  return row;
}
