import { TRPCError } from "@trpc/server";
import { detached } from "./request-context";

export class AggregateCache<Value> {
  private readonly entries = new Map<string, { value: Value; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<Value>>();

  constructor(
    private readonly ttlMs: number,
    private readonly capacity: number,
    // Cálculos diferentes ao mesmo tempo por cache (SUS_CACHE_MAX_PENDING, padrão 6); a fila do PEC faz o resto.
    private readonly maxPending = Math.min(12, Math.max(1, Number.parseInt(process.env.SUS_CACHE_MAX_PENDING ?? "6", 10) || 6)),
  ) {}

  async read(key: string, load: () => Promise<Value>, cacheable: (value: Value) => boolean = () => true) {
    const now = Date.now();
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > now) {
      this.entries.delete(key);
      this.entries.set(key, entry);
      return { value: entry.value, status: "HIT" as const };
    }
    this.entries.delete(key);

    const running = this.pending.get(key);
    if (running) return { value: await running, status: "SHARED" as const };
    if (this.pending.size >= this.maxPending) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Aguarde a conclusão das consultas em andamento." });
    }

    // O cálculo é compartilhado: roda fora do contexto da requisição para não ser cancelado se um dos clientes sair.
    const started = detached(() => Promise.resolve().then(load));
    this.pending.set(key, started);
    try {
      const value = await started;
      if (cacheable(value)) {
        if (this.entries.size >= this.capacity) {
          const oldest = this.entries.keys().next().value;
          if (oldest !== undefined) this.entries.delete(oldest);
        }
        this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
      }
      return { value, status: "MISS" as const };
    } finally {
      this.pending.delete(key);
    }
  }
}
