import { queryPEC } from "./pec-db";

export function normalizeCpf(value: string) { return value.replace(/[.\-\s]/g, ""); }
export function validCpf(value: string) {
  const cpf = normalizeCpf(value);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const size of [9, 10]) {
    const total = Array.from(cpf.slice(0, size)).reduce((sum, digit, index) => sum + Number(digit) * (size + 1 - index), 0);
    const digit = (total * 10 % 11) % 10;
    if (digit !== Number(cpf[size])) return false;
  }
  return true;
}
export type PecAssignment = {
  cnes: string; unit: string; ine: string | null; cbo: string | null; profession: string | null;
  profiles: string[]; resources: string[];
};
export type PecIdentity = { professionalId: string; name: string; assignments: PecAssignment[] };
const reports = (resources: string[]) => resources.some(resource => resource === "Relatórios" || resource.startsWith("Relatórios/"));
export function canReadNominal(resources: string[]) {
  return resources.some(resource => [
    "Acompanhamentos/Cidadãos vinculados", "Gestão de cadastros/Visualizar cadastro individual", "Visualizar prontuário",
  ].includes(resource));
}
export function canReadIndicators(identity: PecIdentity) {
  return identity.assignments.some(assignment => reports(assignment.resources));
}
export function nominalUnits(identity: PecIdentity) {
  return [...new Set(identity.assignments.filter(assignment => canReadNominal(assignment.resources)).map(assignment => assignment.cnes))];
}
type IdentityRow = { professionalId: string; name: string; cnes: string; unit: string; ine: string | null; cbo: string | null; profession: string | null; profile: string; resource: string | null };
export async function lookupPecIdentity(selector: { cpf: string } | { professionalId: string }): Promise<PecIdentity | null> {
  const byCpf = "cpf" in selector;
  const rows = await queryPEC<IdentityRow>(`
    WITH professional AS (
      SELECT p.co_seq_prof, coalesce(nullif(btrim(p.no_social_profissional),''),
        nullif(btrim(p.no_civil_profissional),'')) AS name
      FROM tb_prof p JOIN tb_usuario account ON account.co_seq_usuario=p.co_usuario
      WHERE ${byCpf ? "regexp_replace(p.nu_cpf, '[^0-9]', '', 'g')=$1" : "p.co_seq_prof=$1::bigint"}
        AND account.st_bloqueado=0 AND coalesce(account.st_bloqueado_unificando_bases,0)=0
      LIMIT 2
    )
    SELECT p.co_seq_prof::text AS "professionalId", p.name, unit.nu_cnes AS cnes,
      unit.no_unidade_saude AS unit, team.nu_ine AS ine, cbo.co_cbo_2002 AS cbo, cbo.no_cbo AS profession,
      coalesce(nullif(btrim(profile.no_perfil),''),'Perfil sem descrição') AS profile, resource.no_recurso AS resource
    FROM professional p
    JOIN tb_ator_papel actor ON actor.co_prof=p.co_seq_prof AND actor.st_ativo=1
    LEFT JOIN tb_lotacao assignment ON assignment.co_ator_papel=actor.co_seq_ator_papel
      AND assignment.co_prof=p.co_seq_prof
      AND (assignment.dt_desativacao_lotacao IS NULL OR assignment.dt_desativacao_lotacao>(CURRENT_TIMESTAMP AT TIME ZONE 'America/Bahia'))
    JOIN tb_unidade_saude unit ON unit.st_ativo=1 AND unit.nu_cnes ~ '^[0-9]{7}$'
      AND (unit.co_seq_unidade_saude=assignment.co_unidade_saude OR
        assignment.co_ator_papel IS NULL AND actor.no_tipo_ator_papel IN ('ADMINISTRADOR_MUNICIPAL','GESTOR_MUNICIPAL'))
    LEFT JOIN tb_equipe team ON team.co_seq_equipe=assignment.co_equipe AND team.st_ativo=1
    LEFT JOIN tb_cbo cbo ON cbo.co_cbo=assignment.co_cbo
    JOIN rl_ator_papel_perfil binding ON binding.co_ator_papel=actor.co_seq_ator_papel
    JOIN tb_perfil profile ON profile.co_seq_perfil=binding.co_perfil AND profile.st_ativo=1
    LEFT JOIN tb_perfil_recurso resource ON resource.co_perfil=profile.co_seq_perfil
    WHERE p.name IS NOT NULL AND (SELECT count(*) FROM professional)=1
    ORDER BY unit.nu_cnes, team.nu_ine, profile.no_perfil, resource.no_recurso
  `, [byCpf ? selector.cpf : selector.professionalId]);
  if (!rows.length || new Set(rows.map(row => row.professionalId)).size !== 1) return null;
  const assignments = new Map<string, PecAssignment>();
  for (const row of rows) {
    const key = JSON.stringify([row.cnes, row.ine, row.cbo]);
    const assignment = assignments.get(key) ?? {
      cnes: row.cnes, unit: row.unit, ine: row.ine, cbo: row.cbo, profession: row.profession, profiles: [], resources: [],
    };
    if (!assignment.profiles.includes(row.profile)) assignment.profiles.push(row.profile);
    if (row.resource && !assignment.resources.includes(row.resource)) assignment.resources.push(row.resource);
    assignments.set(key, assignment);
  }
  return { professionalId: rows[0].professionalId, name: rows[0].name, assignments: [...assignments.values()] };
}
