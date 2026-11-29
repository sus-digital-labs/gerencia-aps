// Métricas de laboratório (TTFB, FCP, LCP, CLS) em telas principais, com dados sintéticos e Chromium headless no container.
// Não substituem métricas de campo: medem regressão entre versões no mesmo ambiente. Limites folgados para o container (2 CPUs).
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const routes = ["/", "/vinculos", "/acs", "/relatorios/producao", "/indicador/C1"];

export async function labVitals(ctx) {
  const { email, password, primary, until, command, evaluate, see, open } = ctx;
  await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(response => response.status)").catch(() => undefined);
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => { const form = document.querySelector('form'); form.email.value = ${JSON.stringify(email)};
    form.password.value = ${JSON.stringify(password)}; form.requestSubmit(); })()`);
  await until("Superadmin entrou para as métricas", () => evaluate("location.pathname !== '/login'"));
  // Observadores registrados antes de cada carga (buffered) para LCP e deslocamentos de layout.
  await command("Page.enable", {});
  const { identifier } = await command("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__vitals = { lcp: 0, cls: 0, shifts: [] };
    const describe = node => !node || !node.tagName ? String(node?.nodeName ?? "?") : node.tagName.toLowerCase()
      + (node.id ? "#" + node.id : "") + (node.getAttribute("data-part") ? "[data-part=" + node.getAttribute("data-part") + "]" : "")
      + (typeof node.className === "string" && node.className ? "." + node.className.trim().split(/\s+/).slice(0, 3).join(".") : "");
    new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__vitals.lcp = entry.startTime; })
      .observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) {
      window.__vitals.cls += entry.value;
      window.__vitals.shifts.push({ at: Math.round(entry.startTime), value: Number(entry.value.toFixed(3)), sources: (entry.sources ?? []).slice(0, 4).map(source =>
        describe(source.node) + " " + [source.previousRect, source.currentRect].map(r => [r.x, r.y, r.width, r.height].map(Math.round).join(",")).join(" → ")) });
    } })
      .observe({ type: 'layout-shift', buffered: true });` });
  const results = [];
  try {
    for (const route of routes) {
      await open(`${route}?${primary}&competencia=2025-10`);
      await until(`Tela ${route} carregada`, async () => {
        const busy = await evaluate("document.readyState === 'complete' && document.querySelectorAll('[data-part=\\'skeleton\\'], [aria-busy=\\'true\\']').length");
        return busy === 0;
      }).catch(() => undefined); // bloco que segue carregando não impede a medida; LCP e CLS contam o que já foi pintado
      await delay(800);
      const sample = await evaluate(`(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByName('first-contentful-paint')[0];
        return { ttfb: Math.round(nav.responseStart), fcp: Math.round(fcp?.startTime ?? -1),
          lcp: Math.round(window.__vitals?.lcp ?? -1), cls: Number((window.__vitals?.cls ?? -1).toFixed(3)),
          shifts: (window.__vitals?.shifts ?? []).filter(shift => shift.value >= 0.005) };
      })()`);
      results.push({ route, ...sample });
    }
  } finally {
    await command("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
  console.log(`VITALS ${JSON.stringify(results.map(({ shifts, ...rest }) => rest))}`);
  // Na falha de CLS, o log mostra o que se deslocou (elemento, retângulo antes → depois), sem dado pessoal.
  for (const { route, cls, shifts } of results) if (cls >= 0.1) console.log(`SHIFTS ${route} ${JSON.stringify(shifts)}`);
  for (const { route, fcp, lcp, cls } of results) {
    assert(fcp > 0 && fcp < 3_000, `FCP de ${route} fora do limite de laboratório: ${fcp} ms`);
    assert(lcp > 0 && lcp < 4_000, `LCP de ${route} fora do limite de laboratório: ${lcp} ms`);
    assert(cls >= 0 && cls < 0.1, `CLS de ${route} fora do limite: ${cls}`);
  }
  console.log("PASS métricas de laboratório: FCP < 3 s, LCP < 4 s e CLS < 0,1 nas telas principais");
}
