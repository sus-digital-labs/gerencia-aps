import type { ComponentRef, LegacyEdit, StyleEdit } from "./deda-component-picker";

export type SupportComponent = { component: ComponentRef; note: string; edit?: StyleEdit };
export type Support = { id: string; owner: string; path: string; kind: string; note: string;
  component?: ComponentRef; edit?: LegacyEdit; items?: SupportComponent[];
  status: string; answer?: string; version: number; updatedAt: string };
/** links: endereços internos montados pelo servidor (nunca pelo modelo), já no escopo da sessão. */
export type DedaMessage = { id: string; role: "user" | "assistant"; content: string; at: string;
  meta?: { screen: string; model?: string; source?: "pec"; seconds: number }; links?: { label: string; href: string }[] };
export type DedaNote = { id: string; content: string; dueOn?: string; createdAt: string };
export type ScreenContext = { title: string; context: string; quickActions: { label: string; prompt: string }[] };
export type DedaStatus = { ready: boolean; model: string | null };
/** Nome do modelo mostrado no chat; o modelo local que responde por trás fica só na configuração do servidor. */
export const DEDA_MODEL_LABEL = "Deda Saúde 1.0";

export const supportStatus: Record<string, string> = { new: "aguardando triagem", reviewing: "em análise", waiting: "aguardando detalhe",
  resolved: "resolvido", closed: "encerrado" };
export const supportKinds: Record<string, string> = { bug: "Não funciona", change: "Pedir alteração", question: "Dúvida" };

export async function dedaRequest<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/local/deda${path}`, { method, cache: "no-store", signal,
    headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message ?? "Não foi possível concluir esta ação.");
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}
