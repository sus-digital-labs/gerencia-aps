import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { oralHealthIndicatorCodes } from "@shared/indicator-divergences";
import { pecTeamScopeSchema } from "@shared/pec-scope";
import { CVAT_FILE_LIMIT, readCvatFile, writeCvatFile } from "./analytics/cvat-files";
import { apsCompetenceSchema, type LocalPanelData, type indicatorRequestSchema } from "./indicators";

const codeSchema = z.enum(oralHealthIndicatorCodes);
const percentage = z.number().finite().nonnegative();
const siapsResultSchema = pecTeamScopeSchema.extend({
  month: apsCompetenceSchema,
  code: codeSchema,
  unit: z.literal("percent"),
  value: percentage,
  numerator: percentage.optional(),
  denominator: percentage.optional(),
  exportedAt: z.iso.date(),
}).strict();
const siapsFileSchema = z.object({
  schema: z.literal("sus-analytics-web.siaps-quality-results.v1"),
  results: z.array(siapsResultSchema).min(1),
}).strict();
type SiapsResult = z.infer<typeof siapsResultSchema>;
const siapsFile = "/run/b360/siaps-quality-results.json";
const resultKey = ({ cnes, ine, month, code }: SiapsResult) => `${cnes}:${ine}:${month}:${code}`;

export const indicatorDivergenceRequest = pecTeamScopeSchema.extend({
  code: codeSchema,
  month: z.preprocess(value => typeof value === "string" ? [value] : value,
    z.array(apsCompetenceSchema).min(1).max(4).refine(months =>
      new Set(months).size === months.length && months.every(month => month.slice(0, 4) === months[0]?.slice(0, 4))),
  ),
}).strict();

function parseSiapsFile(bytes: Buffer) {
  const file = siapsFileSchema.parse(JSON.parse(bytes.toString("utf8")));
  if (new Set(file.results.map(resultKey)).size !== file.results.length) throw new Error("Resultados duplicados.");
  return file;
}

function readSiapsResults(): { status: "AVAILABLE" | "MISSING_SOURCE" | "INVALID_SOURCE"; results: SiapsResult[] } {
  try {
    return { status: "AVAILABLE", results: parseSiapsFile(readCvatFile(siapsFile)).results };
  } catch (error) {
    return { status: (error as NodeJS.ErrnoException).code === "ENOENT" ? "MISSING_SOURCE" : "INVALID_SOURCE", results: [] };
  }
}

export function importSiapsQualityResults(bytes: Buffer) {
  let incoming;
  try {
    incoming = parseSiapsFile(bytes);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Confira o formato dos resultados agregados e remova resultados duplicados." });
  }
  const stored = readSiapsResults();
  if (stored.status === "INVALID_SOURCE") {
    throw new TRPCError({ code: "CONFLICT", message: "O arquivo de resultados do Siaps que já está armazenado precisa ser corrigido." });
  }
  const merged = new Map(stored.results.map(row => [resultKey(row), row]));
  let imported = 0;
  for (const row of incoming.results) {
    const key = resultKey(row);
    const previous = merged.get(key);
    if (previous && previous.exportedAt > row.exportedAt) continue;
    merged.set(key, row);
    imported++;
  }
  const output = Buffer.from(JSON.stringify({ schema: incoming.schema, results: [...merged.values()] }));
  if (output.length > CVAT_FILE_LIMIT) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "O conjunto de resultados do Siaps excede 512 KiB." });
  }
  if (imported) writeCvatFile(siapsFile, output);
  return { imported, total: merged.size };
}

type Input = z.infer<typeof indicatorDivergenceRequest>;
type PanelReader = (input: z.infer<typeof indicatorRequestSchema>) => Promise<LocalPanelData>;
type HistoryItem = LocalPanelData["indicators"][number]["history"][number];

export async function loadIndicatorDivergences(input: Input, readPanel: PanelReader) {
  const { cnes, ine, code } = input;
  const periods = [...input.month].sort();
  const history = new Map<string, { result: HistoryItem; sourceThrough: string | null }>();
  for (const month of [...periods].reverse()) {
    if (history.has(month)) continue;
    const panel = await readPanel({ cnes, ine, month, codes: [code] });
    const indicator = panel.indicators.find(item => item.code === code);
    if (!indicator) throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione uma equipe de Saúde Bucal." });
    for (const result of indicator.history) {
      if (!history.has(result.referenceMonth)) history.set(result.referenceMonth, { result, sourceThrough: panel.sourceThrough });
    }
  }

  const publication = readSiapsResults();
  const official = new Map(publication.results.map(row => [resultKey(row), row]));
  const rows = periods.map(month => {
    const comparison = official.get(`${cnes}:${ine}:${month}:${code}`);
    const local = history.get(month);
    const result = local?.result;
    const pec = result?.status === "READY"
      ? { value: result.value, numerator: result.numerator, denominator: result.denominator }
      : null;
    const siaps = comparison ? {
      value: comparison.value, numerator: comparison.numerator ?? null,
      denominator: comparison.denominator ?? null, exportedAt: comparison.exportedAt,
    } : null;
    const difference = pec && siaps && result?.status === "READY" && result.unit === comparison?.unit
      ? Number((pec.value - siaps.value).toFixed(2)) : null;
    const status = difference === null ? "PENDING" : difference === 0 ? "MATCH" : "DIVERGENT";
    return { month, pec, siaps, difference, status, sourceThrough: local?.sourceThrough ?? null,
      pecReason: result && result.status !== "READY" ? result.reason : null };
  });
  return { scope: { cnes, ine, code }, sourceStatus: publication.status, rows };
}
