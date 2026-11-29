import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_RBAC_MATRIX } from "@shared/rbac";
import {
  answerModel, authorizedReport, componentRefSchema, editProposalSchema,
  containsNominalOrClinicalContent, maxConcurrentTurns, modelAnswer, mountDedaRoutes, parseNote, remoteProductQuestion,
  sanitizedAnswer, screenContext, takeModelQuota, withoutPersonalData,
} from "./deda";
import { requestContext } from "./request-context";
import { metricContract, metricText, operationFor, reportStateAnswer } from "./deda-insights";
import type { LocalPrincipal } from "./users";
import {
  DedaHttpError, dedaRequestWithTimeout, failureText, sanitizedClientMessage,
} from "@/local/deda";

const memState = vi.hoisted(() => new Map<string, string>());
const auditLines = vi.hoisted(() => [] as string[]);
const isStatePath = (target: unknown) => typeof target === "string" && target.startsWith("/run/acs-state/");

vi.mock("node:fs", async importOriginal => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    existsSync: (target: Parameters<typeof actual.existsSync>[0]) =>
      isStatePath(target) ? memState.has(String(target)) : actual.existsSync(target),
    readFileSync: ((target: Parameters<typeof actual.readFileSync>[0], options?: Parameters<typeof actual.readFileSync>[1]) =>
      isStatePath(target) ? (memState.get(String(target)) ?? "") : actual.readFileSync(target, options as never)) as typeof actual.readFileSync,
  };
});

vi.mock("node:fs/promises", async importOriginal => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    mkdir: async (target: Parameters<typeof actual.mkdir>[0], options?: Parameters<typeof actual.mkdir>[1]) =>
      isStatePath(target) ? undefined : actual.mkdir(target, options),
    writeFile: async (target: Parameters<typeof actual.writeFile>[0], data: Parameters<typeof actual.writeFile>[1], options?: Parameters<typeof actual.writeFile>[2]) => {
      if (isStatePath(target)) { memState.set(String(target), String(data)); return; }
      return actual.writeFile(target, data, options);
    },
    rename: async (from: Parameters<typeof actual.rename>[0], to: Parameters<typeof actual.rename>[1]) => {
      if (isStatePath(from) && isStatePath(to)) {
        const val = memState.get(String(from));
        if (val !== undefined) { memState.set(String(to), val); memState.delete(String(from)); }
        return;
      }
      return actual.rename(from, to);
    },
    unlink: async (target: Parameters<typeof actual.unlink>[0]) => {
      if (isStatePath(target)) { memState.delete(String(target)); return; }
      return actual.unlink(target);
    },
    readFile: (async (target: Parameters<typeof actual.readFile>[0], options?: Parameters<typeof actual.readFile>[1]) =>
      isStatePath(target) ? (memState.get(String(target)) ?? "") : actual.readFile(target, options as never)) as typeof actual.readFile,
    appendFile: async (target: Parameters<typeof actual.appendFile>[0], data: Parameters<typeof actual.appendFile>[1]) => {
      if (isStatePath(target)) { auditLines.push(String(data)); return; }
      return actual.appendFile(target, data);
    },
  };
});

const tempDirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  memState.clear();
  auditLines.length = 0;
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
  for (const key of ["SUS_DEDA_MODEL_URL", "SUS_DEDA_PROVIDER", "SUS_DEDA_API_KEY_FILE", "SUS_DEDA_USER_HOURLY", "SUS_DEDA_MAX_CONCURRENT"]) delete process.env[key];
});

describe("Deda no perfil local", () => {
  it("aceita somente referência estrutural e edições visuais limitadas", () => {
    expect(componentRefSchema.safeParse({ tag: "button", selector: "main > section:nth-of-type(2) > button" }).success).toBe(true);
    expect(componentRefSchema.safeParse({ tag: "button", selector: "button[aria-label=\"Paciente\"]" }).success).toBe(false);
    expect(componentRefSchema.safeParse({ tag: "button", selector: "main > input" }).success).toBe(false);
    expect(componentRefSchema.safeParse({ tag: "button", selector: "body > div > main > section:nth-of-type(2) > button" }).success).toBe(true);
    expect(componentRefSchema.safeParse({ tag: "button", selector: "div#paciente > button" }).success).toBe(false);
    expect(editProposalSchema.safeParse({ "background-color": "#00d000", "font-weight": "700", "text-align": "center",
      padding: "12px", "border-radius": "8px" }).success).toBe(true);
    expect(editProposalSchema.safeParse({ "background-color": "url(https://example.test)" }).success).toBe(false);
    expect(editProposalSchema.safeParse({ "font-size": "500px" }).success).toBe(false);
    expect(editProposalSchema.safeParse({ padding: "12px; position: fixed" }).success).toBe(false);
    expect(editProposalSchema.safeParse({ text: "<script>" }).success).toBe(false);
    expect(editProposalSchema.safeParse({}).success).toBe(false);
  });
  it("retém instruções de infraestrutura, modelos/provedores com sufixo e stack traces fora da resposta", () => {
    for (const leaked of [
      "Abra /srv/projects/arquivo para continuar",
      "Veja /etc/passwd ou /var/log/app ou /usr/bin/node",
      "Consulte http://localhost:4200/api",
      "A resposta vem do servidor Ollama",
      "Modelo local qwen3",
      "Modelo local qwen3:8b e qwen2.5",
      "Executado via glm-4.5, llama3, deepseek-r1, claude-3, gpt-4o",
      "Provedores zhipu, z.ai, openai e anthropic",
      "TypeError: x at modelAnswer (deda.ts:278:1)",
      "RangeError: limite excedido",
      // Stack frame isolado: sem prefixo "Error:" e sem caminho absoluto.
      "at async <anonymous> (deda.ts:278:1)",
      "at async () => { }",
    ]) {
      expect(sanitizedAnswer(leaked), leaked).toMatch(/menu do aplicativo/);
    }
    expect(sanitizedAnswer("Abra Equipes e selecione a competência.")).toBe("Abra Equipes e selecione a competência.");
  });

  it("orienta pela tela sem modelo configurado", async () => {
    const answer = await modelAnswer([{ id: "1", role: "user", content: "Onde vou?", at: "" }], "/relatorios/producao", {
      name: "Teste", email: null, role: "admin", cnes: null, profession: null,
    });
    expect(answer).toMatch(/Relatórios/);
    expect(answer).toMatch(/Produção/);
  });

  it("descreve o agendamento do CSV conforme os controles existentes", async () => {
    const answer = await modelAnswer([{ id: "1", role: "user", content: "Onde encontro relatórios e como agendar um CSV?", at: "" }], "/relatorios", {
      name: "Teste", email: null, role: "admin", cnes: null, profession: null,
    });
    expect(answer).toMatch(/Deda IA.*Tarefas > Relatórios recorrentes/);
    expect(answer).toMatch(/Baixar CSV/);
    expect(answer).not.toMatch(/envi|e-mail|equipe/i);
  });

  it("usa o modelo maior para metodologia e filtra uma resposta indevida", async () => {
    process.env.SUS_DEDA_MODEL_URL = "http://model.test";
    const mock = vi.fn(async (_url: string, init: RequestInit) => {
      const input = JSON.parse(String(init.body));
      expect(input.model).toBe("qwen3:8b");
      expect(input.options.num_predict).toBe(200);
      expect(input.messages[0].content).toMatch(/Não invente dados/);
      // O modelo local também recebe só a pergunta canônica: nada de texto livre nem histórico.
      expect(input.messages).toHaveLength(2);
      expect(input.messages[1]).toEqual({ role: "user", content: "Como consultar um indicador e sua metodologia?" });
      return { ok: true, json: async () => ({ message: { content: "Veja o backend em /srv/projects" } }) };
    });
    vi.stubGlobal("fetch", mock);
    const answer = await modelAnswer([{ id: "1", role: "user", content: "Explique a metodologia do indicador", at: "" }], "/equipes", {
      name: "Teste", email: null, role: "admin", cnes: null, profession: null,
    });
    expect(mock).toHaveBeenCalledOnce();
    expect(answer).toMatch(/menu do aplicativo/);
    expect(answer).not.toMatch(/backend|\/srv\//i);
  });

  it("descreve a tela e transforma pedidos de anotação em notas pessoais", () => {
    expect(screenContext("/relatorios/producao")).toMatchObject({ title: "Relatórios" });
    expect(screenContext("/relatorios/producao").context).toMatch(/^Tela Relatórios da plataforma\. /);
    expect(screenContext("/rota-desconhecida").title).toBe("Saúde Brasil 360");
    expect(screenContext("/").quickActions).toHaveLength(3);
    const today = new Date(2026, 10, 26);
    expect(parseNote("Anota que preciso revisar o indicador C1 amanhã", today)).toEqual({ content: "preciso revisar o indicador C1 amanhã", dueOn: "2026-11-27" });
    expect(parseNote("anote: conferir a lista nominal", today)).toEqual({ content: "conferir a lista nominal" });
    expect(parseNote("Como anoto uma visita?", today)).toBeNull();
    expect(parseNote("Anotações da equipe estão onde?", today)).toBeNull();
    expect(answerModel("Onde fica a tela?")).toBeNull();
  });

  describe("provedor externo de baixo custo", () => {
    const admin = { name: "Teste", email: null, role: "admin" as const, cnes: null, profession: null };
    const remote = () => {
      const dir = mkdtempSync(join(tmpdir(), "deda-"));
      tempDirs.push(dir);
      writeFileSync(join(dir, "key"), "chave-sintetica\n");
      process.env.SUS_DEDA_PROVIDER = "zhipu";
      process.env.SUS_DEDA_API_KEY_FILE = join(dir, "key");
    };

    it("usa os modelos baratos e envia só a pergunta canônica, sem histórico nem dados pessoais", async () => {
      remote();
      const mock = vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toBe("https://api.z.ai/api/paas/v4/chat/completions");
        expect((init.headers as Record<string, string>).Authorization).toBe("Bearer chave-sintetica");
        const input = JSON.parse(String(init.body));
        expect(input.model).toBe("glm-4.5-flash");
        expect(input.thinking).toEqual({ type: "disabled" });
        const sent = JSON.stringify(input.messages);
        expect(sent).not.toMatch(/Visitas da unidade sintética|123\.456\.789-09|898 0010 0000 0001|joana@example\.test|\(75\) 99999-0000|Quais visitas atrasadas/);
        expect(input.messages).toHaveLength(2);
        expect(input.messages[1]).toEqual({ role: "user", content: "Como exportar o relatório de produção em CSV?" });
        expect(input.messages[0].content).toMatch(/apenas que é a Deda/);
        return { ok: true, json: async () => ({ choices: [{ message: { content: "Abra Relatórios no menu e escolha a unidade." } }] }) };
      });
      vi.stubGlobal("fetch", mock);
      const answer = await modelAnswer([
        { id: "1", role: "user", content: "Quais visitas atrasadas?", at: "" },
        { id: "2", role: "assistant", content: "Visitas da unidade sintética: 3 atrasadas.", at: "", meta: { screen: "ACS", source: "pec", seconds: 0 } },
        { id: "3", role: "user", content: "Joana Example, CPF 123.456.789-09, CNS 898 0010 0000 0001, joana@example.test, (75) 99999-0000.", at: "" },
        { id: "4", role: "user", content: "Como exporto o relatório de produção?", at: "" },
      ], "/relatorios", admin);
      expect(mock).toHaveBeenCalledOnce();
      expect(answer).toBe("Abra Relatórios no menu e escolha a unidade.");
      expect(answerModel("Explique a metodologia do indicador C1")).toBe("glm-4.5-air");
      // Identificador pessoal no turno atual também bloqueia o envio a modelos:
      expect(remoteProductQuestion("CPF 123.456.789-09, CNS 898 0010 0000 0001. Como exporto o relatório de produção?")).toBeNull();
    });

    it("reduz a pergunta a uma allowlist fechada e detecta nome com narrativa clínica", () => {
      expect(remoteProductQuestion("Como exporto o relatório de produção?")).toBe("Como exportar o relatório de produção em CSV?");
      expect(remoteProductQuestion("Onde vejo relatórios?")).toBe("Como consultar os relatórios do aplicativo?");
      expect(remoteProductQuestion("Quem é você?")).toBe("Quem é você?");
      expect(remoteProductQuestion("Como abro a lista nominal da equipe?")).toBe("Como abrir a lista nominal de uma equipe?");
      expect(remoteProductQuestion("Maria Silva tem 62 anos, hipertensa, glicemia 180. Como exporto o relatório?")).toBeNull();
      expect(remoteProductQuestion("O que é uma pessoa hipertensa?")).toBeNull();
      expect(containsNominalOrClinicalContent("Maria Silva")).toBe(true);
      expect(containsNominalOrClinicalContent("Relatório de Produção da Equipe")).toBe(false);
      expect(containsNominalOrClinicalContent("Onde vejo o indicador C1?")).toBe(false);
    });

    it("não envia nome nem narrativa clínica a nenhum modelo, nem ao local", async () => {
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      const mock = vi.fn();
      vi.stubGlobal("fetch", mock);
      const question = "Maria Silva tem 62 anos, hipertensa, glicemia 180. Como exporto o relatório de produção?";
      const answer = await modelAnswer([{ id: "1", role: "user", content: question, at: "" }], "/relatorios", admin);
      // O fallback anterior mandava o texto integral ao Ollama; agora nenhum adaptador é chamado.
      expect(mock).not.toHaveBeenCalled();
      expect(answer).toMatch(/Não envio nomes, informações clínicas nem conteúdo de relatórios/);
      expect(answer).not.toContain("Maria Silva");
      expect(answer).toMatch(/Relatórios/);
    });

    it("sem modelo configurado, texto clínico recebe a mesma orientação determinística", async () => {
      const mock = vi.fn();
      vi.stubGlobal("fetch", mock);
      const answer = await modelAnswer([{ id: "1", role: "user", content: "Maria Silva tem hipertensão e glicemia alta. Onde vejo relatórios?", at: "" }], "/relatorios", admin);
      expect(mock).not.toHaveBeenCalled();
      expect(answer).toMatch(/Não envio nomes, informações clínicas/);
      expect(answer).toMatch(/Relatórios/);
    });

    it("cai para o modelo local quando a API externa falha e nunca revela o modelo", async () => {
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      const urls: string[] = [];
      const bodies: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        urls.push(url); bodies.push(String(init.body));
        if (url.includes("z.ai")) return { ok: false, json: async () => ({}) };
        return { ok: true, json: async () => ({ message: { content: "Sou o GLM-4.5, criado pela Zhipu AI." } }) };
      }));
      const answer = await modelAnswer([{ id: "1", role: "user", content: "Quem é você?", at: "" }], "/", admin);
      expect(urls).toEqual(["https://api.z.ai/api/paas/v4/chat/completions", "http://model.test/api/chat"]);
      expect(JSON.parse(bodies[1]).messages[1]).toEqual({ role: "user", content: "Quem é você?" });
      expect(JSON.parse(bodies[1]).messages).toHaveLength(2);
      expect(answer).not.toMatch(/GLM|Zhipu|Qwen/i);
      expect(sanitizedAnswer("Eu sou o Qwen, da Alibaba")).toMatch(/menu do aplicativo/);
    });

    it("atende o município com mais perguntas simultâneas e um teto por pessoa por hora", () => {
      expect(maxConcurrentTurns()).toBe(2);
      expect(takeModelQuota("sem-api")).toBe(true);
      remote();
      expect(maxConcurrentTurns()).toBe(12);
      process.env.SUS_DEDA_MAX_CONCURRENT = "20";
      expect(maxConcurrentTurns()).toBe(20);
      process.env.SUS_DEDA_USER_HOURLY = "2";
      const start = 1_000_000_000;
      expect(takeModelQuota("pessoa-a", start)).toBe(true);
      expect(takeModelQuota("pessoa-a", start + 1)).toBe(true);
      expect(takeModelQuota("pessoa-a", start + 2)).toBe(false);
      expect(takeModelQuota("pessoa-b", start + 2)).toBe(true);
      expect(takeModelQuota("pessoa-a", start + 3_600_001)).toBe(true);
    });

    it("acima do teto da hora a pergunta vai só para o modelo local", async () => {
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      const urls: string[] = [];
      const bodies: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { urls.push(url); bodies.push(String(init.body)); return { ok: true, json: async () => ({ message: { content: "Abra Relatórios." } }) }; }));
      expect(await modelAnswer([{ id: "1", role: "user", content: "Onde vejo relatórios?", at: "" }], "/", admin, { remote: false })).toBe("Abra Relatórios.");
      expect(urls).toEqual(["http://model.test/api/chat"]);
      expect(JSON.parse(bodies[0]).messages).toHaveLength(2);
      expect(JSON.parse(bodies[0]).messages[1]).toEqual({ role: "user", content: "Como consultar os relatórios do aplicativo?" });
    });

    it("remove CPF, CNS, e-mail e telefone sem tocar em CNES, INE e competência", () => {
      expect(withoutPersonalData("CNES 2345678, INE 0001234567, competência 2026-11")).toBe("CNES 2345678, INE 0001234567, competência 2026-11");
      expect(withoutPersonalData("cpf 12345678909 e cns 898001000000001")).toBe("cpf [CPF removido] e cns [CNS removido]");
    });

    it("propaga cancelamento via signal explícito e requestContext sem acionar fallback Ollama", async () => {
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      const urls: string[] = [];
      let fetchSignal: AbortSignal | undefined;
      vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
        urls.push(url);
        fetchSignal = init?.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
        });
      }));

      // 1. Signal explícito
      const explicit = new AbortController();
      const p1 = modelAnswer([{ id: "1", role: "user", content: "Como exporto?", at: "" }], "/relatorios", admin, { signal: explicit.signal });
      explicit.abort();
      await expect(p1).rejects.toMatchObject({ name: "AbortError" });
      expect(fetchSignal?.aborted).toBe(true);
      expect(urls).toEqual(["https://api.z.ai/api/paas/v4/chat/completions"]);

      // 2. Via requestContext
      urls.length = 0;
      const ctxController = new AbortController();
      const p2 = requestContext.run({ signal: ctxController.signal, id: "req-1" }, () =>
        modelAnswer([{ id: "1", role: "user", content: "Como exporto?", at: "" }], "/relatorios", admin));
      ctxController.abort();
      await expect(p2).rejects.toMatchObject({ name: "AbortError" });
      expect(urls).toEqual(["https://api.z.ai/api/paas/v4/chat/completions"]);
    });

    it("aborta por timeout de 120s sem acionar fallback Ollama", async () => {
      vi.useFakeTimers();
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      const urls: string[] = [];
      vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
        urls.push(url);
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("timeout")), { once: true });
        });
      }));

      const promise = modelAnswer([{ id: "1", role: "user", content: "Como exporto?", at: "" }], "/relatorios", admin);
      const assertion = expect(promise).rejects.toThrow(/timeout/);
      await vi.advanceTimersByTimeAsync(120_000);
      await assertion;
      expect(urls).toEqual(["https://api.z.ai/api/paas/v4/chat/completions"]);
    });

    it("POST /turns libera activeTurns imediatamente no aborto, respeita maxConcurrentTurns e não grava resposta espúria", async () => {
      remote();
      process.env.SUS_DEDA_MODEL_URL = "http://model.test";
      process.env.SUS_DEDA_MAX_CONCURRENT = "1";

      const userA: LocalPrincipal = {
        id: "user-a",
        name: "Usuário A",
        email: "a@example.test",
        role: "user",
        cnes: "1111111",
        profession: "Enfermeiro",
        permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro],
      };
      const userB: LocalPrincipal = { ...userA, id: "user-b", name: "Usuário B", email: "b@example.test" };
      let currentUser = userA;

      const app = express();
      app.use("/api", (req, res, next) => {
        const controller = new AbortController();
        res.on("close", () => { if (!res.writableEnded) controller.abort(new Error("cliente desistiu")); });
        requestContext.run({ signal: controller.signal, id: "test-req" }, next);
      });
      mountDedaRoutes(app, () => currentUser, () => true);

      const server = http.createServer(app);
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const port = (server.address() as { port: number }).port;

      const callCounts: string[] = [];
      let releaseFirstFetch!: () => void;
      let firstFetchStarted!: () => void;
      const firstStartedPromise = new Promise<void>(r => { firstFetchStarted = r; });

      vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
        callCounts.push(url);
        if (callCounts.length === 1) {
          firstFetchStarted();
          return new Promise((resolve, reject) => {
            releaseFirstFetch = () => resolve({ ok: true, json: async () => ({ choices: [{ message: { content: "ok" } }] }) });
            init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
          });
        }
        return Promise.resolve({ ok: true, json: async () => ({ choices: [{ message: { content: "Abra Relatórios no menu." } }] }) });
      }));

      try {
        // Dispara turno do userA e aguarda fetch iniciar
        const req1 = http.request({ host: "127.0.0.1", port, path: "/api/local/deda/turns", method: "POST",
          headers: { "Content-Type": "application/json" } });
        req1.on("error", () => undefined);
        req1.end(JSON.stringify({ message: "Como exporto o relatório?", path: "/relatorios" }));
        await firstStartedPromise;

        // Enquanto userA está ativo (maxConcurrentTurns = 1), userB recebe 429
        currentUser = userB;
        const concurrentResp = await new Promise<{ status: number; body: string }>((resolve, reject) => {
          const r = http.request({ host: "127.0.0.1", port, path: "/api/local/deda/turns", method: "POST",
            headers: { "Content-Type": "application/json" } }, res => {
            let data = "";
            res.on("data", chunk => { data += chunk; });
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
          });
          r.on("error", reject);
          r.end(JSON.stringify({ message: "Pergunta concorrente", path: "/relatorios" }));
        });
        expect(concurrentResp.status).toBe(429);

        // Aborta requisição do userA
        currentUser = userA;
        req1.destroy();
        await new Promise(resolve => setTimeout(resolve, 40));

        // Próximo POST /turns do userA funciona imediatamente (200, não 429) e não acionou Ollama no aborto
        const nextResp = await new Promise<{ status: number; body: string }>((resolve, reject) => {
          const r = http.request({ host: "127.0.0.1", port, path: "/api/local/deda/turns", method: "POST",
            headers: { "Content-Type": "application/json" } }, res => {
            let data = "";
            res.on("data", chunk => { data += chunk; });
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
          });
          r.on("error", reject);
          r.end(JSON.stringify({ message: "Como exporto o relatório?", path: "/relatorios" }));
        });
        expect(nextResp.status).toBe(200);
        expect(callCounts).toEqual([
          "https://api.z.ai/api/paas/v4/chat/completions",
          "https://api.z.ai/api/paas/v4/chat/completions",
        ]);
        const saved = JSON.parse(memState.get("/run/acs-state/deda.json") ?? "{}");
        const assistantMsgs = (saved.conversations ?? []).flatMap((c: { messages: Array<{ role: string; content: string }> }) =>
          c.messages.filter(m => m.role === "assistant"));
        expect(assistantMsgs.some((m: { content: string }) => m.content.includes("Não consegui responder agora"))).toBe(false);
        releaseFirstFetch?.();
      } finally {
        await new Promise<void>(resolve => server.close(() => resolve()));
      }
    });
  });

  describe("política definitiva: nenhum modelo recebe dado individual ou conteúdo de relatório", () => {
    const admin: LocalPrincipal = { id: "admin-1", name: "Gestor", email: "g@example.test", role: "admin", cnes: null, profession: null };
    const canary = "CANARIO-RELATORIO-SINTETICO-9f3a";
    const jobId = "11111111-1111-4111-8111-111111111111";
    const ref = "a".repeat(32);
    type Reply = { status: number; body: string };
    function seedReport(owner: string) {
      memState.set("/run/acs-state/deda.json", JSON.stringify({
        conversations: [], activities: [], support: [], notes: [],
        jobs: [{ id: jobId, owner, kind: "producao", cnes: "1111111", month: "2026-10", cadence: "weekly",
          nextRun: "2099-01-01T00:00:00.000Z", status: "Relatório pronto para baixar", file: jobId, ref }],
      }));
      memState.set(`/run/acs-state/deda-exports/${jobId}.csv`, `nome,cns,desfecho\n${canary},898001000000001,hipertensao\n`);
    }
    function call(port: number, method: string, path: string, body?: unknown): Promise<Reply> {
      return new Promise((resolve, reject) => {
        const req = http.request({ host: "127.0.0.1", port, path, method,
          headers: body ? { "Content-Type": "application/json" } : {} }, res => {
          let data = ""; res.on("data", chunk => { data += chunk; });
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
        });
        req.on("error", reject);
        req.end(body ? JSON.stringify(body) : undefined);
      });
    }
    async function withServer(current: () => LocalPrincipal | undefined, run: (port: number) => Promise<void>) {
      const app = express();
      mountDedaRoutes(app, current, () => true);
      const server = http.createServer(app);
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      try { await run((server.address() as { port: number }).port); }
      finally { await new Promise<void>(resolve => server.close(() => resolve())); }
    }

    it("A. relatório com canário fica fora de todo payload de modelo e chega só à pessoa, uma vez", async () => {
      seedReport("admin-1");
      const dir = mkdtempSync(join(tmpdir(), "deda-"));
      tempDirs.push(dir);
      writeFileSync(join(dir, "key"), "chave-sintetica\n");
      process.env.SUS_DEDA_PROVIDER = "zhipu";
      process.env.SUS_DEDA_API_KEY_FILE = join(dir, "key");
      const payloads: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
        payloads.push(String(init.body));
        return { ok: true, json: async () => ({ choices: [{ message: { content: "Abra Relatórios e ajuste os filtros." } }] }) };
      }));
      await withServer(() => admin, async port => {
        const turn = await call(port, "POST", "/api/local/deda/turns", { message: "Quem é você?", path: "/relatorios" });
        expect(turn.status).toBe(200);
        expect(payloads).toHaveLength(1);
        expect(payloads[0]).not.toContain(canary);
        expect(payloads[0]).not.toContain("898001000000001");
        expect(turn.body).not.toContain(canary);
        // Estado do relatório: determinístico, sem abrir o arquivo e sem chamar modelo.
        const state = await call(port, "POST", "/api/local/deda/turns", { message: "Meus relatórios estão prontos?", path: "/relatorios" });
        expect(state.body).toContain("pronto para baixar");
        expect(state.body).not.toContain(canary);
        expect(payloads).toHaveLength(1);
        // Download: confirmação humana, ticket curto de uso único e referência opaca.
        const confirm = await call(port, "POST", `/api/local/deda/reports/${jobId}/download`);
        expect(confirm.status).toBe(200);
        const { ticket } = JSON.parse(confirm.body) as { ticket: string };
        expect(ticket).toMatch(/^[0-9a-f]{48}$/);
        const file = await call(port, "GET", `/api/local/deda/downloads/${ref}?ticket=${ticket}`);
        expect(file.status).toBe(200);
        expect(file.body).toContain(canary);
        const again = await call(port, "GET", `/api/local/deda/downloads/${ref}?ticket=${ticket}`);
        expect(again.status).toBe(404);
      });
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(auditLines.join("")).not.toContain(canary);
      expect(auditLines.join("")).toMatch(/report\.download/);
    });

    it("B. sem sessão humana o assistente não baixa; outro dono e perfil sem exportação também não", async () => {
      seedReport("admin-1");
      await withServer(() => undefined, async port => {
        expect((await call(port, "GET", `/api/local/deda/downloads/${ref}?ticket=x`)).status).toBe(401);
        expect((await call(port, "POST", `/api/local/deda/reports/${jobId}/download`)).status).toBe(401);
      });
      await withServer(() => ({ ...admin, id: "admin-2" }), async port => {
        expect((await call(port, "POST", `/api/local/deda/reports/${jobId}/download`)).status).toBe(404);
      });
      seedReport("acs-1");
      const acs: LocalPrincipal = { id: "acs-1", name: "ACS", email: null, role: "user", cnes: "1111111", profession: "ACS",
        permissions: [...DEFAULT_RBAC_MATRIX.acs] };
      await withServer(() => acs, async port => {
        expect((await call(port, "POST", `/api/local/deda/reports/${jobId}/download`)).status).toBe(404);
      });
    });

    it("C. texto sensível e anexo respondem determinístico, sem fallback e sem gravar conteúdo", async () => {
      const mock = vi.fn();
      vi.stubGlobal("fetch", mock);
      await withServer(() => admin, async port => {
        const turn = await call(port, "POST", "/api/local/deda/turns", { message: "Maria Silva, CPF 123.456.789-09, hipertensa, glicemia 180. Como exporto o relatório?", path: "/relatorios" });
        expect(turn.status).toBe(200);
        expect(mock).not.toHaveBeenCalled();
        expect(turn.body).toMatch(/Não envio nomes/);
        expect(turn.body).not.toContain("Maria Silva");
        const attach = await call(port, "POST", "/api/local/deda/turns", { message: "Resuma este arquivo.\n\n[Anexo: relatorio.csv]\nnome,cns\nCANARIO-ANEXO,123", path: "/relatorios" });
        expect(attach.status).toBe(200);
        expect(attach.body).toMatch(/Não leio o conteúdo de anexos/);
        expect(attach.body).not.toContain("CANARIO-ANEXO");
        expect(mock).not.toHaveBeenCalled();
      });
      expect(memState.get("/run/acs-state/deda.json") ?? "").not.toContain("CANARIO-ANEXO");
    });

    it("D. histórico com conteúdo nominal não contamina o próximo turno", async () => {
      memState.set("/run/acs-state/deda.json", JSON.stringify({ conversations: [{ id: "c1c1c1c1-1111-4111-8111-111111111111", owner: "admin-1", title: "Histórico",
        updatedAt: new Date().toISOString(), messages: [
          { id: "m1", role: "assistant", content: `Lista nominal: ${canary}`, at: new Date().toISOString() },
          { id: "m2", role: "user", content: "Maria Silva tem diabetes.", at: new Date().toISOString() },
        ] }], jobs: [], activities: [], support: [], notes: [] }));
      const dir = mkdtempSync(join(tmpdir(), "deda-"));
      tempDirs.push(dir);
      writeFileSync(join(dir, "key"), "chave-sintetica\n");
      process.env.SUS_DEDA_PROVIDER = "zhipu";
      process.env.SUS_DEDA_API_KEY_FILE = join(dir, "key");
      const payloads: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
        payloads.push(String(init.body));
        return { ok: true, json: async () => ({ choices: [{ message: { content: "Abra Relatórios." } }] }) };
      }));
      await withServer(() => admin, async port => {
        const turn = await call(port, "POST", "/api/local/deda/turns", { conversationId: "c1c1c1c1-1111-4111-8111-111111111111", message: "Quem é você?", path: "/relatorios" });
        expect(turn.status).toBe(200);
        expect(payloads).toHaveLength(1);
        expect(payloads[0]).not.toContain(canary);
        expect(payloads[0]).not.toContain("Maria Silva");
        expect(payloads[0]).not.toContain("Lista nominal");
        expect(JSON.parse(payloads[0]).messages).toHaveLength(2);
      });
    });

    it("E. orientação, métricas agregadas e estado continuam úteis", () => {
      expect(operationFor("Como está o C4?").kind).toBe("metrics");
      expect(operationFor("E o C5?")).toEqual({ kind: "metrics", code: "C5" });
      expect(operationFor("Meus relatórios estão prontos?").kind).toBe("reportState");
      expect(operationFor("Como exporto o relatório de produção?")).toEqual({ kind: "report", intent: expect.objectContaining({ kind: "producao" }) });
      expect(reportStateAnswer([{ kind: "producao", month: "2026-10", status: "Relatório pronto para baixar", ready: true }]).content).toMatch(/1 pronto/);
      const meta = { code: "C4", name: "Diabetes", month: "2026-10", cnes: "1111111", ine: "0000000001" };
      const zero = metricContract({ status: "READY", numerator: 0, denominator: 1200, value: 0 }, meta);
      expect(zero).toMatchObject({ status: "READY", numerator: 0, denominator: 1200, percent: 0, total: 12 });
      const empty = metricContract({ status: "NO_DATA" }, meta);
      expect(empty).toMatchObject({ status: "NO_DATA", percent: null, denominator: null });
      const small = metricContract({ status: "READY", numerator: 1, denominator: 300, value: 33.3 }, meta);
      expect(small).toMatchObject({ status: "SUPPRESSED", numerator: null, denominator: null, percent: null });
      expect(metricContract({ status: "API_UNAVAILABLE" }, meta).status).toBe("API_UNAVAILABLE");
      expect(metricText(zero, "UBS Alfa")).toMatch(/0 de 1200 pontos de boas práticas .* 12 pessoas elegíveis/);
      expect(metricText(metricContract({ status: "READY", numerator: 2520, denominator: 97, value: 25.98 }, { ...meta, code: "C2" }), "UBS Alfa"))
        .toMatch(/2520 pontos somados em 97 pessoas elegíveis/);
    });

    it("F. permissões humanas amplas não ampliam o contrato do modelo", async () => {
      const dir = mkdtempSync(join(tmpdir(), "deda-"));
      tempDirs.push(dir);
      writeFileSync(join(dir, "key"), "chave-sintetica\n");
      process.env.SUS_DEDA_PROVIDER = "zhipu";
      process.env.SUS_DEDA_API_KEY_FILE = join(dir, "key");
      const payloads: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
        payloads.push(String(init.body));
        return { ok: true, json: async () => ({ choices: [{ message: { content: "Abra Relatórios." } }] }) };
      }));
      const basic: LocalPrincipal = { ...admin, id: "u-basic", role: "user", permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro] };
      await modelAnswer([{ id: "1", role: "user", content: "Como exporto o relatório de produção?", at: "" }], "/relatorios", basic);
      await modelAnswer([{ id: "1", role: "user", content: "Como exporto o relatório de produção?", at: "" }], "/relatorios", admin);
      expect(payloads).toHaveLength(2);
      const [first, second] = payloads.map(body => (JSON.parse(body) as { messages: unknown[] }).messages);
      expect(first[1]).toEqual({ role: "user", content: "Como exportar o relatório de produção em CSV?" });
      expect(second[1]).toEqual(first[1]);
      for (const body of payloads) {
        const messages = (JSON.parse(body) as { messages: { role: string; content: string }[] }).messages;
        expect(messages[1].content).not.toMatch(/cnes|ine|superadmin|admin-1|1111111|Maria|hipertens/i);
      }
    });
  });

  describe("authorizedReport com ine e sanitização na UI da Deda", () => {
    it("restringe agendamento de relatório em Deda por ine e feature:reports-export", () => {
      const oneTeam: LocalPrincipal = {
        id: "u-1",
        name: "Enfermeira 1",
        email: "e1@example.test",
        role: "user",
        cnes: "1111111",
        profession: "Enfermeiro",
        permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro],
        pecIdentity: {
          professionalId: "70",
          name: "Enfermeira 1",
          assignments: [
            { cnes: "1111111", unit: "UBS 1", ine: "0000000001", cbo: "223565", profession: "Enfermeiro", profiles: ["eSF"], resources: ["Relatórios"] },
          ],
        },
      };
      expect(authorizedReport(oneTeam, "producao", "1111111", "0000000001")).toBe(true);
      expect(authorizedReport(oneTeam, "producao", "1111111", "0000000002")).toBe(false);
      expect(authorizedReport(oneTeam, "producao", "2222222", "0000000001")).toBe(false);

      const noExport = { ...oneTeam, permissions: [...DEFAULT_RBAC_MATRIX.acs] };
      expect(authorizedReport(noExport, "producao", "1111111", "0000000001")).toBe(false);
    });

    it("sanitiza mensagens técnicas e trata 429, timeout e cancelamento em deda.tsx", async () => {
      for (const unsafe of [
        "/srv/projects/app/index.ts falhou",
        "Leia /etc/passwd ou /var/log/syslog",
        "Erro no PostgreSQL em http://127.0.0.1:5432",
        "Falha no provedor glm-4.5-flash ou Ollama",
        "Modelo qwen3 e qwen3:8b indisponíveis",
        "Falha em llama3, deepseek-r1, claude-3, gpt-4o, zhipu, z.ai, openai, anthropic",
        "TypeError: x at modelAnswer (deda.ts:278:1)",
        "at async <anonymous>",
        "Error: falha interna",
      ]) {
        expect(sanitizedClientMessage(unsafe), unsafe).toBe("");
      }
      expect(sanitizedClientMessage("Aguarde alguns segundos antes de tentar novamente.")).toBe("Aguarde alguns segundos antes de tentar novamente.");

      expect(failureText(new Error("aborted"), true)).toBe("Resposta interrompida.");
      expect(failureText(new DedaHttpError("", 429))).toMatch(/Muitas perguntas em sequência/);
      expect(failureText(new DedaHttpError("", 504))).toMatch(/demorou além do esperado/);
      expect(failureText(new DOMException("aborted", "AbortError"), false)).toMatch(/demorou além do esperado/);
      expect(failureText(new TypeError("Failed to fetch"))).toMatch(/Sem conexão/);
      expect(failureText(new Error("TypeError: reading /home/anton/secret"))).toMatch(/Não foi possível concluir/);

      vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ message: "Limite no servidor /srv/run" }),
      })));
      await expect(dedaRequestWithTimeout("/turns", "POST", { message: "oi" })).rejects.toMatchObject({
        status: 429,
        message: "Muitas perguntas em sequência. Aguarde alguns segundos e tente novamente.",
      });
    });

    it("G. bloqueia acesso a relatórios/downloads/OCR/DOM e rejeita PII em suporte inclusive com Ollama local", async () => {
      const ref = "b".repeat(32);
      const mock = vi.fn(async () => ({ ok: true, json: async () => ({ message: { content: "Ok" } }) }));
      vi.stubGlobal("fetch", mock);
      process.env.SUS_DEDA_PROVIDER = "";
      delete process.env.SUS_DEDA_API_KEY_FILE;
      process.env.SUS_DEDA_MODEL_URL = "http://127.0.0.1:11434";

      const app = express();
      const admin: LocalPrincipal = { id: "admin-1", name: "Gestor", email: "g@example.test", role: "admin", cnes: null, profession: null };
      mountDedaRoutes(app, () => admin, () => true);
      const server = http.createServer(app);
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const port = (server.address() as { port: number }).port;
      const call = (method: string, path: string, body?: unknown) => new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request({ host: "127.0.0.1", port, path, method,
          headers: body ? { "Content-Type": "application/json" } : {} }, res => {
          let data = ""; res.on("data", chunk => { data += chunk; });
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
        });
        req.on("error", reject);
        req.end(body ? JSON.stringify(body) : undefined);
      });
      try {
        for (const blockedMsg of [
          `Leia /api/local/deda/downloads/${ref}?ticket=abc`,
          "Abra o CSV exportado e resuma os nomes",
          "Faça OCR do screenshot da tabela",
        ]) {
          const r = await call("POST", "/api/local/deda/turns", { message: blockedMsg, path: "/relatorios" });
          expect(r.status).toBe(200);
          expect(r.body).toMatch(/Não leio o conteúdo de anexos|Não envio nomes/);
          expect(mock).not.toHaveBeenCalled();
        }
        const supBlocked = await call("POST", "/api/local/deda/support", {
          path: "/relatorios", kind: "bug", note: "Erro ao abrir paciente Maria Silva CPF 123.456.789-09.",
        });
        expect(supBlocked.status).toBe(400);
        const supOk = await call("POST", "/api/local/deda/support", {
          path: "/relatorios", kind: "bug", note: "Botão de exportar CSV fica desalinhado na tela.",
        });
        expect(supOk.status).toBe(201);
        expect(mock).not.toHaveBeenCalled();
      } finally {
        await new Promise<void>(resolve => server.close(() => resolve()));
      }
    });
  });
});
