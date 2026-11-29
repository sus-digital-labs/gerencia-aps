import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Contexto de cada requisição da API: o sinal que dispara quando o cliente desiste (fechou a aba, trocou de filtro)
 * e o identificador de correlação devolvido em X-Request-Id e usado nos logs. Consultas ao PEC leem o sinal daqui
 * quando não recebem um explícito, então uma tela abandonada não deixa consulta órfã no banco.
 */
export const requestContext = new AsyncLocalStorage<{ signal: AbortSignal; id: string }>();

/** Executa fora do contexto da requisição: cálculos compartilhados (cache) não são cancelados por um só cliente. */
export function detached<T>(work: () => Promise<T>) {
  return requestContext.exit(work);
}
