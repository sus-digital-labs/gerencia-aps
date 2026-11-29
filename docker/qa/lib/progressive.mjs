// Carregamento progressivo e cancelamento real contra o app de teste com falhas injetadas (SUS_QA_FAULTS=1).
import assert from "node:assert/strict";
import pg from "pg";
import { request, until } from "./harness.mjs";

export async function progressiveChecks(ctx) {
  const { login, email, password, primary, evaluate, open, see, click } = ctx;
  const faultSession = await login(password);
  assert.equal(faultSession.status, 204);
  const faultCookie = faultSession.headers.get("set-cookie").split(";")[0];
  // Correlação: toda resposta da API traz um id curto (X-Request-Id) para cruzar com o log.
  assert.match((await request("/api/local/freshness", { headers: { cookie: faultCookie } })).headers.get("x-request-id") ?? "", /^[0-9a-f]{12}$/);
  // Cancelamento real: o cliente desiste de uma consulta lenta e o PostgreSQL deixa de executá-la (pg_cancel_backend).
  const sleepers = async () => {
    const watcher = new pg.Client({ host: "fixture-pec", database: "esus", user: "postgres", password: process.env.SUS_FIXTURE_PEC_PASSWORD });
    await watcher.connect();
    try {
      return (await watcher.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE state = 'active' AND query ILIKE '%pg_sleep%' AND pid <> pg_backend_pid()")).rows[0].n;
    } finally { await watcher.end(); }
  };
  const giveUp = new AbortController();
  const slow = request("/api/local/qa/pg-sleep?seconds=25", { headers: { cookie: faultCookie }, signal: giveUp.signal }).catch(() => "abortada");
  await until("Consulta lenta em execução no PEC", async () => (await sleepers()) > 0);
  const abortedAt = Date.now();
  giveUp.abort();
  assert.equal(await slow, "abortada");
  await until("PostgreSQL parou a consulta abandonada", async () => (await sleepers()) === 0);
  assert(Date.now() - abortedAt < 8_000, "a consulta abandonada deveria parar em segundos, não seguir até o statement_timeout");
  // Navegador: os indicadores aparecem enquanto o ranking (15 s) ainda carrega; a falha da qualidade fica isolada;
  // dá para navegar durante o carregamento.
  await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(response => response.status)").catch(() => undefined);
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => { const form = document.querySelector('form'); form.email.value = ${JSON.stringify(email)};
    form.password.value = ${JSON.stringify(password)}; form.requestSubmit(); })()`);
  await until("Superadmin no app com falhas", () => evaluate("location.pathname !== '/login'"));
  const finished = path => `performance.getEntriesByType('resource').some(entry => entry.name.includes(${JSON.stringify(path)}))`;
  await open(`/?${primary}&competencia=2025-10`);
  const openedAt = Date.now();
  await until("Indicadores na tela antes do ranking lento", () => evaluate(`Boolean(document.querySelector('[data-indicator-code="C1"]')) && !${finished("/api/local/gamification")}`));
  assert(Date.now() - openedAt < 12_000, "os indicadores não podem esperar o ranking de 15 s");
  assert.equal(await evaluate(finished("/api/local/quality")), true, "a qualidade (falha 503) já respondeu");
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-indicator-code="C1"]'))`), true, "a falha da qualidade não derruba os indicadores");
  await until("Ranking lento chega depois", () => evaluate(finished("/api/local/gamification")));
  assert(Date.now() - openedAt >= 14_000, "o ranking só chega depois do atraso");
  // Navegar durante o carregamento: abre o Dashboard e troca de tela antes do ranking responder.
  await open(`/?${primary}&competencia=2025-09`);
  await until("Dashboard em nova competência", () => evaluate(`Boolean(document.querySelector('[data-indicator-code]'))`));
  await click("aside nav a[href^='/equipes'], aside nav a[href^='/teams']");
  await until("Navegou durante o carregamento", () => evaluate("location.pathname === '/equipes' || location.pathname === '/teams'"));
  console.log("PASS carregamento progressivo: indicadores antes do ranking lento, falha isolada, navegação livre e cancelamento real no PEC");
}
