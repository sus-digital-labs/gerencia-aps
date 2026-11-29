import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearchParams } from "react-router-dom";
import { firstApsCompetence, shiftApsCompetence } from "@shared/aps-competence";
import { evaluationPagePath } from "@shared/feedback-consultas";
import { indicatorDivergencePagePath } from "@shared/indicator-divergences";
import type { IndicatorCode } from "@shared/aps-indicators";
import type { Filters } from "@/components/filters/GlobalFilters";
import type { LocalPanelData } from "../../../backend/local/indicators";
import type { PecTeam } from "../../../backend/local/pec-directory";
import type { loadContributions, loadRoster } from "../../../backend/local/nominal";

type Directory = { teams: PecTeam[]; month: string | null; currentMonth: string };
export type PecPanel = LocalPanelData & { cache: { status: "MISS" | "HIT" | "SHARED"; ttlSeconds: number } };
export type PecMetric = PecPanel["indicators"][number];
export type PecResult = PecMetric["history"][number];
export type NominalPage = Awaited<ReturnType<typeof loadRoster>> | Awaited<ReturnType<typeof loadContributions>>;

export const pecStatus = {
  READY: "Apurado no PEC",
  NO_DATA: "Sem dados",
  API_UNAVAILABLE: "Consulta indisponível",
  MISSING_REQUIRED_CRITERIA: "Evidência parcial",
  BLOCKED_BY_DATA_CONTRACT: "Fonte pendente",
} as const;

export const formatPecNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
export function formatPecValue(result: Extract<PecResult, { status: "READY" }>) {
  const suffix = { percent: "%", per_person: " por pessoa", factor: " ×", score: " / 10" };
  return `${formatPecNumber.format(result.value)}${suffix[result.unit]}`;
}

/** Erro de uma rota local com o status HTTP, para a política de nova tentativa e mensagens por situação. */
export class PecHttpError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "PecHttpError"; }
}

/** Teto de espera de uma consulta: acima disso o bloco mostra o erro e oferece tentar de novo, sem travar os outros. */
const PEC_TIMEOUT_MS = 35_000;

/** fetch com cancelamento (troca de filtro ou de tela) e tempo limite, com mensagens em português. */
async function pecFetch(url: string, init: RequestInit, signal?: AbortSignal) {
  // Combinação manual (sem AbortSignal.any/timeout), para funcionar também nos celulares mais antigos usados em campo.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, PEC_TIMEOUT_MS);
  const forward = () => controller.abort();
  if (signal?.aborted) controller.abort(); else signal?.addEventListener("abort", forward, { once: true });
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new PecHttpError("A consulta ao PEC demorou demais. Tente de novo ou reduza o recorte.", 504);
    if (signal?.aborted) throw error;
    throw new TypeError("Não foi possível falar com o serviço local. Confira a conexão e tente de novo.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
  }
}

export async function pecJson<T>(resource: string, params?: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const response = await pecFetch(`/api/local/${resource}${params ? `?${params}` : ""}`, {}, signal);
  return parsePecResponse<T>(response);
}

export async function pecPost<T>(resource: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await pecFetch(`/api/local/${resource}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }, signal);
  return parsePecResponse<T>(response);
}

async function parsePecResponse<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    throw new Error("Sua sessão expirou.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 403 && body?.code === "PASSWORD_CHANGE_REQUIRED") window.location.replace("/trocar-senha");
    throw new PecHttpError(body?.message ?? "A consulta ao PEC local falhou.", response.status);
  }
  return response.json() as Promise<T>;
}

export function usePecScope(enabled = true, teamTypes?: readonly string[]) {
  const [search, setSearch] = useSearchParams();
  const { pathname } = useLocation();
  const normalizedPath = pathname.replace(/\/+$/, "");
  const evaluations = normalizedPath === evaluationPagePath;
  const divergences = normalizedPath === indicatorDivergencePagePath;
  // Telas cujo recorte depende de um recurso de lotação próprio recebem só as equipes dessas unidades.
  const resourceView = ["/relatorios", "/reports", "/feedback/relatorio-atendimentos", "/feedback/pse", "/procedimentos"].some(path => pathname === path || pathname.startsWith(path + "/"))
    ? "reports" : ["/qualidade", "/data-quality"].includes(normalizedPath) ? "quality" : normalizedPath === "/vigilancia" || normalizedPath === "/vigilancia/aedes" ? "vigilance" : undefined;
  const nominal = pathname!=="/vinculo-acompanhamento/resultado" && ["/territorio", "/saude-mulher",
    "/cidadaos-visitados", "/familias-visitadas", "/desempenho-por-microarea", "/vinculo-acompanhamento", "/atendimentos-pessoa", "/feedback/tria", "/aedes-aegypti", "/risco-cardiovascular", "/imunizacao", "/bolsa-familia",
  ].some(path => pathname === path || pathname.startsWith(path + "/"));
  const view = evaluations ? "avaliacoes" : divergences ? "divergencias" : resourceView ?? (nominal ? "nominal" : undefined);
  const directory = useQuery({
    queryKey: ["pec-directory", view],
    queryFn: ({ signal }) => pecJson<Directory>("directory", view ? new URLSearchParams({ view }) : undefined, signal),
    retry: false,
    enabled,
    staleTime: 60_000,
  });
  const availableTeams = directory.data?.teams ?? [];
  const teams = teamTypes ? availableTeams.filter(team => team.typeCode !== null && teamTypes.includes(team.typeCode)) : availableTeams;
  const preferred = teams.find(team => team.typeCode === "70" && team.hasRoster) ?? teams[0];
  const requestedUnit = search.get("cnes");
  const cnes = teams.some(team => team.cnes === requestedUnit) ? requestedUnit : preferred?.cnes;
  const unitTeams = teams.filter(team => team.cnes === cnes);
  const team = unitTeams.find(item => item.ine === (search.get("ine") || preferred?.ine)) ?? unitTeams[0];
  const currentMonth = directory.data?.currentMonth ?? "";
  const standardMonth = directory.data?.month ?? (currentMonth ? shiftApsCompetence(currentMonth, -1) : "");
  const candidate = search.get("competencia");
  const month = candidate && /^\d{4}-(0[1-9]|1[0-2])$/.test(candidate) &&
    candidate >= firstApsCompetence && candidate <= currentMonth ? candidate : standardMonth;
  const [yearValue, monthValue] = month.split("-").map(Number);
  const filters: Filters = { month: monthValue || undefined, year: yearValue || undefined, unitId: team?.cnes, teamId: team?.ine };
  const units = Array.from(new Map(teams.map(item => [item.cnes, { id: item.cnes, name: item.unitName }])).values());

  function select(nextTeam: PecTeam | undefined, competence: string) {
    if (!nextTeam || !competence) return;
    setSearch(previous => {
      const params = new URLSearchParams(previous);
      params.set("cnes", nextTeam.cnes);
      params.set("ine", nextTeam.ine);
      params.set("competencia", competence);
      return params;
    });
  }

  function update(next: Filters) {
    const eligible = teams.filter(item => item.cnes === next.unitId);
    const selected = eligible.find(item => item.ine === next.teamId) ?? eligible[0];
    const proposed = `${next.year}-${String(next.month).padStart(2, "0")}`;
    const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(proposed) && proposed >= firstApsCompetence && proposed <= currentMonth;
    select(selected, valid ? proposed : month);
  }

  const linkParams = team ? new URLSearchParams({ cnes: team.cnes, ine: team.ine, competencia: month }) : new URLSearchParams();
  // Lista nominal só nas unidades com recurso nominal no PEC (null para o superadmin, que vê todas).
  const nominalCnes = (directory.data as { nominalCnes?: string[] | null } | undefined)?.nominalCnes;
  const nominalAllowed = Boolean(team) && (nominalCnes === null || Boolean(team && nominalCnes?.includes(team.cnes)));
  return {
    directory, team, teams, units, unitTeams, filters, month, currentMonth, update, linkParams, nominalAllowed,
    reset: () => select(preferred, standardMonth),
    selectTeam: (nextTeam: PecTeam) => select(nextTeam, month),
  };
}

export function usePecPanel(team: PecTeam | undefined, month: string, codes?: readonly IndicatorCode[]) {
  return useQuery({
    queryKey: ["pec-brasil-360", team?.cnes, team?.ine, month, codes],
    enabled: Boolean(team && month),
    retry: false,
    staleTime: 300_000,
    queryFn: ({ signal }) => {
      if (!team) throw new Error("Selecione uma equipe do PEC.");
      const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine, month });
      for (const code of codes ?? []) params.append("code", code);
      return pecJson<PecPanel>("indicators", params, signal);
    },
  });
}
