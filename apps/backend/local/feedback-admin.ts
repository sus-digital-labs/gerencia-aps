import { open } from "node:fs/promises";
import { loadPecFreshness } from "./freshness";
import { queryPEC } from "./pec-db";
import { listLocalUsers } from "./users";

export async function loadFeedbackAudit() {
  const file = await open("/run/acs-state/access-audit.ndjson","r").catch((error:NodeJS.ErrnoException)=>{
    if (error.code==="ENOENT") return null;
    throw error;
  });
  if (!file) return [];
  try {
    const stat=await file.stat();
    const size=Math.min(stat.size,131072);
    const buffer=Buffer.alloc(size);
    await file.read(buffer,0,size,stat.size-size);
    const records=buffer.toString().split("\n").slice(size<stat.size ? 1 : 0).flatMap(line=>{
      try {
        const value=JSON.parse(line);
        if (typeof value.actor!=="string" || typeof value.at!=="string" || typeof value.resource!=="string"
          || !["allowed","denied"].includes(value.result)) return [];
        return [{ actor:value.actor as string,at:value.at as string,resource:value.resource as string,
          result:value.result==="allowed" ? "Permitido" : "Recusado",
          cnes:typeof value.cnes==="string" && /^\d{7}$/.test(value.cnes) ? value.cnes : null }];
      } catch { return []; }
    }).slice(-120).reverse();
    const people = new Map((await listLocalUsers()).map(user=>[user.id,user.name]));
    return records.map(record=>({...record,actor:record.actor==="superadmin" ? "Superadmin local" : people.get(record.actor) ?? "Conta local excluída"}));
  } finally { await file.close(); }
}

export async function loadFeedbackPermissions() {
  return queryPEC<{profile:string;resources:string[]}>(`
    SELECT p.no_perfil AS profile,array_agg(DISTINCT r.no_recurso ORDER BY r.no_recurso) AS resources
    FROM public.tb_perfil p JOIN public.tb_perfil_recurso r ON r.co_perfil=p.co_seq_perfil
    WHERE p.st_ativo=1 AND r.no_recurso IS NOT NULL GROUP BY p.no_perfil ORDER BY p.no_perfil LIMIT 100
  `,[],{timeoutMs:6_000});
}

export async function loadFeedbackSync() {
  return queryPEC<{origin:string;last:string|null;sessions:number;finished:number}>(`
    SELECT coalesce(k.no_cds_tipo_origem,'Origem sem identificação') AS origin,
      to_char(max(s.dt_ultima_sincronizacao),'YYYY-MM-DD HH24:MI') AS last,
      count(*)::int AS sessions,count(*) FILTER (WHERE s.dt_fim IS NOT NULL)::int AS finished
    FROM public.tb_sessao_sincronizacao s LEFT JOIN public.tb_cds_tipo_origem k ON k.co_cds_tipo_origem=s.co_origem
    WHERE s.dt_inicio >= current_date-interval '30 days' AND s.dt_inicio<current_date+1
    GROUP BY k.no_cds_tipo_origem ORDER BY k.no_cds_tipo_origem NULLS LAST
  `,[],{timeoutMs:6_000});
}

export type OperationalAlert = {
  id: string;
  severity: "danger" | "warn" | "info";
  title: string;
  detail: string;
  actionHref?: string;
  actionLabel?: string;
};

export async function loadFeedbackAlerts(hasSiapsComplements: boolean) {
  const [freshness, counts] = await Promise.all([
    loadPecFreshness().catch(() => null),
    queryPEC<{ noTeam: number; invalidTeam: number; postDeath: number }>(`
      SELECT
        (SELECT count(*)::int FROM public.tb_cidadao c
          WHERE c.st_ativo=1 AND c.st_ativo_para_exibicao=1 AND c.st_faleceu=0 AND c.dt_obito IS NULL
            AND nullif(btrim(c.no_cidadao),'') IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.tb_cidadao_vinculacao_equipe v WHERE v.co_cidadao=c.co_seq_cidadao AND v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0)) AS "noTeam",
        (SELECT count(*)::int FROM public.tb_cidadao_vinculacao_equipe v
          JOIN public.tb_cidadao c ON c.co_seq_cidadao=v.co_cidadao
          WHERE v.st_saida_cadastro_obito=0 AND v.st_saida_cadastro_territorio=0
            AND c.st_ativo=1 AND c.st_ativo_para_exibicao=1 AND c.st_faleceu=0 AND c.dt_obito IS NULL
            AND NOT EXISTS (SELECT 1 FROM public.tb_equipe e JOIN public.tb_unidade_saude u ON u.co_seq_unidade_saude=e.co_unidade_saude
              WHERE u.nu_cnes=v.nu_cnes AND e.nu_ine=v.nu_ine AND e.st_ativo=1 AND u.st_ativo=1)) AS "invalidTeam",
        (SELECT count(DISTINCT c.co_seq_cidadao)::int
          FROM public.tb_cidadao c
          JOIN public.tb_fat_cidadao_pec cp ON cp.co_cidadao=c.co_seq_cidadao
          WHERE c.dt_obito IS NOT NULL AND (
            EXISTS (SELECT 1 FROM public.tb_fat_atendimento_individual f
              WHERE f.co_fat_cidadao_pec=cp.co_seq_fat_cidadao_pec
                AND f.co_dim_tempo > to_char(c.dt_obito::date, 'YYYYMMDD')::int
                AND f.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::int)
            OR EXISTS (SELECT 1 FROM public.tb_fat_visita_domiciliar v
              WHERE v.co_fat_cidadao_pec=cp.co_seq_fat_cidadao_pec
                AND v.co_dim_tempo > to_char(c.dt_obito::date, 'YYYYMMDD')::int
                AND v.co_dim_tempo <= to_char(current_date, 'YYYYMMDD')::int)
          )) AS "postDeath"
    `, [], { timeoutMs: 10_000 }).then(rows => rows[0] ?? { noTeam: 0, invalidTeam: 0, postDeath: 0 }),
  ]);

  const alerts: OperationalAlert[] = [];
  if (freshness?.stale) {
    alerts.push({
      id: "pec-stale",
      severity: "warn",
      title: `Defasagem de ${freshness.lagDays} dia(s) nos fatos consolidados do PEC`,
      detail: `Último fato consolidado em ${freshness.factsThrough ?? "—"}, enquanto há atendimentos/fichas até ${(freshness.attendancesThrough ?? freshness.formsThrough ?? "").slice(0, 10) || "—"}.`,
      actionHref: "/administracao/ultima-sincronizacao",
      actionLabel: "Ver sincronização",
    });
  }
  if (counts.postDeath > 0) {
    alerts.push({
      id: "post-death-events",
      severity: "danger",
      title: `${counts.postDeath} cidadão(s) com evento posterior à data do óbito`,
      detail: "Atendimentos ou visitas com data de realização maior que dt_obito no PEC local.",
      actionHref: "/qualidade",
      actionLabel: "Revisar em Qualidade",
    });
  }
  if (counts.invalidTeam > 0 || counts.noTeam > 0) {
    alerts.push({
      id: "team-link-inconsistency",
      severity: "warn",
      title: `${counts.noTeam} cadastro(s) sem equipe e ${counts.invalidTeam} vínculo(s) em INE inativo`,
      detail: "Cidadãos ativos exibíveis que dependem de vinculação ou remanejamento diretamente no PEC.",
      actionHref: "/qualidade",
      actionLabel: "Abrir Qualidade de Dados",
    });
  }
  if (!hasSiapsComplements) {
    alerts.push({
      id: "missing-siaps-complements",
      severity: "info",
      title: "Complementos do SIAPS (CVAT6 / IBGE / PBF-BPC) pendentes",
      detail: "A nota consolidada do quadrimestre (CVAT6) e os tetos financeiros exigem importação dos arquivos complementares.",
      actionHref: "/administracao/importar-dados",
      actionLabel: "Importar complementos",
    });
  }

  return {
    checkedAt: new Date().toISOString(),
    freshness,
    counts,
    alerts,
  };
}

export async function loadExternalSystemsInventory() {
  const freshness = await loadPecFreshness().catch(() => null);
  return {
    checkedAt: new Date().toISOString(),
    systems: [
      {
        id: "pec-replica",
        name: "e-SUS APS PEC (réplica local somente leitura)",
        mode: "PostgreSQL Read-Only",
        status: freshness ? (freshness.stale ? "connected_stale" : "connected") : "unavailable",
        detail: freshness
          ? `Conectada. Fatos consolidados até ${freshness.factsThrough ?? "—"}; atendimentos até ${(freshness.attendancesThrough ?? "").slice(0, 10) || "—"}.`
          : "Indisponível no momento.",
        limitation: "Sem escrita, DDL ou manipulação de filas no PEC de produção.",
      },
      {
        id: "siaps-egestor",
        name: "SIAPS / e-Gestor APS",
        mode: "Importação manual autorizada (CSV / JSON)",
        status: "manual_import",
        detail: "Utilizado para conciliar classificação pública municipal, IBGE/SCNES, PBF/BPC e avaliações do Meu SUS Digital.",
        limitation: "Sem credencial privada automatizada neste painel; conciliação explícita na tela de importação.",
      },
      {
        id: "cadsus-rnds",
        name: "CadSUS / RNDS Nacional",
        mode: "Não sincronizado diretamente",
        status: "external_unlinked",
        detail: "Produção e vacinação registradas fora da base municipal do PEC podem diferir do consolidado nacional.",
        limitation: "Diferenças de imunização e exames externos são sinalizadas nos cards sem fabricar dados.",
      },
      {
        id: "deda-ai",
        name: "Deda IA (Orientação do produto)",
        mode: "Allowlist canônica sem PII",
        status: "isolated",
        detail: "Bloqueia nomes, CPF, CNS, conteúdo clínico, anexos, downloads, OCR, screenshot e DOM antes de qualquer adaptador.",
        limitation: "Relatórios exportados são baixados somente pelo humano autenticado via ticket único.",
      },
    ],
  };
}
