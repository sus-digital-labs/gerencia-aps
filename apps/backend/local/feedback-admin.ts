import { open } from "node:fs/promises";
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
