import type { Request } from "express";

/**
 * Janela fixa por chave, em memória e com teto rígido. Consultar não cria entrada: só uma falha ou uma solicitação
 * conta, então um cliente bloqueado não faz o mapa crescer. Passado o teto, as entradas mais antigas saem.
 */
export class WindowLimiter {
  private readonly hits = new Map<string, { count: number; ends: number }>();
  constructor(private readonly limit: number, private readonly windowMs: number, private readonly maxKeys = 5_000) {}

  /** Segundos até liberar, ou 0 se a chave ainda tem cota. */
  blockedFor(key: string, now = Date.now()) {
    const current = this.hits.get(key);
    if (!current || current.ends <= now) return 0;
    return current.count >= this.limit ? Math.max(1, Math.ceil((current.ends - now) / 1000)) : 0;
  }
  hit(key: string, now = Date.now()) {
    const current = this.hits.get(key);
    if (current && current.ends > now) { current.count += 1; return; }
    this.hits.delete(key);
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
    this.hits.set(key, { count: 1, ends: now + this.windowMs });
  }
}

/**
 * Origem da requisição para os limites. X-Forwarded-For só vale quando a requisição chegou pelo proxy reverso
 * configurado (Host em SUS_ALLOWED_HOSTS): a porta do perfil escuta só em 127.0.0.1, e o último endereço é o que
 * o proxy acrescentou. Nos demais casos, o endereço da conexão.
 */
export function clientKey(req: Request, throughProxy: boolean) {
  const forwarded = throughProxy
    ? (req.get("x-forwarded-for") ?? "").split(",").map(value => value.trim()).filter(Boolean).at(-1)
    : undefined;
  return (forwarded || req.socket.remoteAddress || "local").slice(0, 64);
}
