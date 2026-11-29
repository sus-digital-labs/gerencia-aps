// Compatibilidade procedimento × CBO da Tabela Unificada (SIGTAP). Os dados ficam em data/sigtap.json
// (origem, referências e digests dos arquivos usados) e este módulo só valida e expõe o que as consultas precisam.
import sigtap from "./data/sigtap.json" with { type: "json" };

type Range = readonly [code: string, cbo: string, first: string, last: string];
type Digest = readonly [competence: string, archive: string, sha256: string];

const competence = /^\d{6}$/;
function validated() {
  const ranges = sigtap.procedureRanges as unknown as Range[];
  const digests = sigtap.archiveDigests as unknown as Digest[];
  // Falha cedo se o arquivo de dados vier corrompido ou fora do formato, em vez de responder com faixas erradas.
  if (!competence.test(sigtap.firstCompetence) || !competence.test(sigtap.lastCompetence)) throw new Error("SIGTAP: competências inválidas em data/sigtap.json");
  if (!ranges.length || ranges.some(([code, cbo, first, last]) => !/^\d{10}$/.test(code) || !/^\w{6}$/.test(cbo)
    || !competence.test(first) || !competence.test(last) || first > last)) throw new Error("SIGTAP: faixa inválida em data/sigtap.json");
  if (digests.some(([month, archive, sha]) => !competence.test(month) || !archive.endsWith(".zip") || !/^[0-9a-f]{64}$/.test(sha))) {
    throw new Error("SIGTAP: digest inválido em data/sigtap.json");
  }
  return { ranges, digests };
}
const { ranges, digests } = validated();

export const SIGTAP_FIRST_COMPETENCE: string = sigtap.firstCompetence;
export const SIGTAP_LAST_COMPETENCE: string = sigtap.lastCompetence;
export const sigtapProcedureRanges: readonly Range[] = ranges;
export const sigtapArchiveDigests: readonly Digest[] = digests;

export function sigtapCompatibilityParameter(codes: readonly string[]) {
  const included = new Set(codes);
  return JSON.stringify(sigtapProcedureRanges
    .filter(([code]) => included.has(code))
    .map(([code, cbo, first_month, last_month]) => ({ code, cbo, first_month, last_month })));
}
