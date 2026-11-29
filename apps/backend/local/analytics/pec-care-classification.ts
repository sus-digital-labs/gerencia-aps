import type { PecTeamScope } from "@shared/pec-scope";
import {
  CARE_LINE_CODES, CARE_LINE_SHORT_LABELS, classifyCareLineState,
  type CareClassificationLineStatus, type CareLineCode, type CareLineTag,
} from "@shared/territorial-classification";
import type { NominalPracticeItem } from "@shared/indicator-practices";
import { loadChronicContributions } from "./pec-chronic-care";
import { loadMaternalContributions } from "./pec-maternal-care";
import { loadPreventiveContributions } from "./pec-preventive-care";

export type TeamCareRowSummary = {
  person: string;
  numerator: number;
  denominator: number;
  cohortStage?: "ongoing" | "completed" | "postpartum";
  pendingPracticeIds: string[];
};

type CachedLineResult = {
  expiresAt: number;
  available: boolean;
  reason?: string;
  rows: TeamCareRowSummary[];
};

const CACHE_TTL_MS = 45_000;
const lineCache = new Map<string, CachedLineResult>();

async function fetchLineRows(
  scope: PecTeamScope,
  code: CareLineCode,
  month: string,
  currentMonth: string,
): Promise<{ available: boolean; reason?: string; rows: TeamCareRowSummary[] }> {
  const key = `${scope.cnes}|${scope.ine}|${month}|${code}`;
  const now = Date.now();
  const cached = lineCache.get(key);
  if (cached && cached.expiresAt > now) {
    return { available: cached.available, reason: cached.reason, rows: cached.rows };
  }
  try {
    const req = { ...scope, month, currentMonth, page: 1, pageSize: 5000 };
    const result = code === "C2" || code === "C3"
      ? await loadMaternalContributions({ ...req, code })
      : code === "C4" || code === "C5" || code === "C6"
        ? await loadChronicContributions({ ...req, code })
        : await loadPreventiveContributions(req);
    // Sem PII no cache compartilhado: guarda apenas id interno, contagem e práticas pendentes.
    const rows: TeamCareRowSummary[] = result.rows.flatMap(row => {
      if (!row.person) return [];
      const pendingPracticeIds = (row.practices ?? [])
        .filter(item => item.status === "pending" || item.status === "incomplete")
        .map(item => item.id);
      return [{
        person: String(row.person),
        numerator: row.numerator,
        denominator: row.denominator,
        cohortStage: "cohortStage" in row
          ? (row.cohortStage as "ongoing" | "completed" | "postpartum" | undefined)
          : undefined,
        pendingPracticeIds,
      }];
    });
    if (lineCache.size >= 48) {
      const oldestKey = lineCache.keys().next().value;
      if (oldestKey) lineCache.delete(oldestKey);
    }
    lineCache.set(key, { expiresAt: now + CACHE_TTL_MS, available: true, rows });
    return { available: true, rows };
  } catch (error) {
    const reason = error instanceof Error && error.message
      ? error.message
      : `Fonte local indisponível para ${code}.`;
    if (lineCache.size >= 48) {
      const oldestKey = lineCache.keys().next().value;
      if (oldestKey) lineCache.delete(oldestKey);
    }
    lineCache.set(key, { expiresAt: now + 15_000, available: false, reason, rows: [] });
    return { available: false, reason, rows: [] };
  }
}

export type TeamCareClassificationIndex = {
  byPerson: Map<string, CareLineTag[]>;
  rowsByLine: Record<CareLineCode, TeamCareRowSummary[]>;
  lineStatuses: CareClassificationLineStatus[];
  idsByLine: Record<CareLineCode, string[]>;
  withAnyCareIds: string[];
  pendingCareIds: string[];
  hasUnavailableLines: boolean;
};

export async function loadTeamCareClassification(input: PecTeamScope & {
  month: string;
  currentMonth: string;
  allowedLines: readonly CareLineCode[];
}): Promise<TeamCareClassificationIndex> {
  const allowedSet = new Set<CareLineCode>(input.allowedLines);
  const settled = await Promise.all(
    CARE_LINE_CODES.map(async code => {
      if (!allowedSet.has(code)) {
        return {
          code,
          available: false,
          reason: "Perfil sem autorização para visualizar esta linha clínica.",
          rows: [] as TeamCareRowSummary[],
        };
      }
      const res = await fetchLineRows(input, code, input.month, input.currentMonth);
      return { code, ...res };
    }),
  );

  const byPerson = new Map<string, CareLineTag[]>();
  const byPersonAndLine = new Map<string, CareLineTag>();
  const rowsByLine: Record<CareLineCode, TeamCareRowSummary[]> = {
    C2: [], C3: [], C4: [], C5: [], C6: [], C7: [],
  };
  const idsByLine: Record<CareLineCode, string[]> = {
    C2: [], C3: [], C4: [], C5: [], C6: [], C7: [],
  };
  const withAnyCareSet = new Set<string>();
  const pendingCareSet = new Set<string>();
  const lineStatuses: CareClassificationLineStatus[] = [];

  for (const item of settled) {
    rowsByLine[item.code] = item.rows;
    const seenInLine = new Set<string>();
    for (const row of item.rows) {
      seenInLine.add(row.person);
      const state = classifyCareLineState({
        numerator: row.numerator,
        denominator: row.denominator,
        cohortStage: row.cohortStage,
      });
      const tag: CareLineTag = {
        code: item.code,
        label: CARE_LINE_SHORT_LABELS[item.code],
        state,
        numerator: row.numerator,
        denominator: row.denominator,
        ...(row.cohortStage ? { cohortStage: row.cohortStage } : {}),
      };
      const composite = `${row.person}|${item.code}`;
      const prev = byPersonAndLine.get(composite);
      if (!prev || prev.state === "eligible_met" || (prev.state === "eligible_partial" && state === "eligible_pending")) {
        byPersonAndLine.set(composite, tag);
      }
      withAnyCareSet.add(row.person);
      if (state === "eligible_pending" || state === "eligible_partial") {
        pendingCareSet.add(row.person);
      }
    }
    idsByLine[item.code] = [...seenInLine];
    lineStatuses.push({
      code: item.code,
      available: item.available,
      eligibleCount: seenInLine.size,
      ...(item.reason ? { reason: item.reason } : {}),
    });
  }

  for (const [composite, tag] of byPersonAndLine) {
    const person = composite.split("|")[0];
    const list = byPerson.get(person) ?? [];
    list.push(tag);
    byPerson.set(person, list);
  }
  for (const list of byPerson.values()) {
    list.sort((a, b) => a.code.localeCompare(b.code));
  }

  return {
    byPerson,
    rowsByLine,
    lineStatuses,
    idsByLine,
    withAnyCareIds: [...withAnyCareSet],
    pendingCareIds: [...pendingCareSet],
    hasUnavailableLines: lineStatuses.some(line => !line.available),
  };
}
