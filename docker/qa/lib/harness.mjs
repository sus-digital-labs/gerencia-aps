// Peças comuns do QA local: endereço do app de teste, espera com prazo, requisição e ciclo do processo.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

export const origin = "http://127.0.0.1:3000";

export async function until(description, check) {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch {
      // Server and browser navigation briefly close their connections during startup.
    }
    await delay(120);
  }
  throw new Error(description);
}

export function request(path, options) {
  return fetch(`${origin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(30_000), ...options });
}

// Domínio do proxy HTTPS autorizado, como em produção (Nginx Proxy Manager com X-Forwarded-Proto).
export const proxyHost = "painel.example.test";
export function startApp(env = { ...process.env, SUS_ALLOWED_HOSTS: proxyHost }) {
  return spawn(process.execPath, ["dist/pec-local.js"], { env, stdio: "inherit" });
}

export async function stopApp(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(resolve => child.once("exit", resolve));
  child.kill();
  await exited;
}
