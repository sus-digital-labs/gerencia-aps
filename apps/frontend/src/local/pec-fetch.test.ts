import { afterEach, describe, expect, it, vi } from "vitest";
import { PecHttpError, pecJson } from "./pec";

/** fetch que só termina quando o sinal aborta, como uma consulta pesada no PEC. */
function hangingFetch() {
  return vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
  }));
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Consultas ao PEC: tempo limite e cancelamento", () => {
  it("desiste em 35 s com erro 504 em português, sem travar outras consultas", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    const pending = pecJson("reports/producao");
    const assertion = expect(pending).rejects.toMatchObject({ name: "PecHttpError", status: 504 });
    await vi.advanceTimersByTimeAsync(35_000);
    await assertion;
  });

  it("cancela quando a tela troca de filtro (sinal do react-query) e não confunde com tempo limite", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const controller = new AbortController();
    const pending = pecJson("indicators", undefined, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("falha de rede vira TypeError (permite uma nova tentativa) e 4xx vira PecHttpError com o status", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("network"))));
    await expect(pecJson("directory")).rejects.toBeInstanceOf(TypeError);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: "Sem permissão." }), { status: 403 }))));
    const error = await pecJson("directory").catch(failure => failure);
    expect(error).toBeInstanceOf(PecHttpError);
    expect(error).toMatchObject({ status: 403, message: "Sem permissão." });
  });
});
