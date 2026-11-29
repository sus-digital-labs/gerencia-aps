// Capturas para a critique e a regressão visual (SUS_QA_SHOTS=1; SUS_QA_SHOTS_FULL=1 para as seis resoluções).
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

export async function captureShots(ctx) {
  const { email, password, primary, until, command, evaluate, see, open } = ctx;
  const shot = async (name, width, height) => {
    const metrics = await command("Page.getLayoutMetrics", {});
    const fullHeight = Math.min(2400, Math.ceil(metrics.cssContentSize?.height ?? height));
    const { data } = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: Math.max(height, fullHeight), scale: 1 } });
    writeFileSync(`/shots/${name}.png`, Buffer.from(data, "base64"));
  };
  const settle = async () => {
    await until("Tela estável para captura", async () => {
      const busy = await evaluate("document.querySelectorAll('[data-part=\\'skeleton\\'], [aria-busy=\\'true\\']').length");
      return busy === 0 || busy === undefined;
    }).catch(() => undefined);
    await delay(700);
  };
  // SUS_QA_SHOTS_FULL=1: as seis resoluções da regressão visual (celular pequeno, celular, tablet, notebook, desktop, monitor amplo).
  const viewports = process.env.SUS_QA_SHOTS_FULL === "1"
    ? [["celular-pequeno", 320, 640, true], ["celular", 390, 844, true], ["tablet", 768, 1024, true], ["notebook", 1366, 768, false], ["desktop", 1440, 900, false], ["monitor-amplo", 1920, 1080, false]]
    : [["celular", 390, 844, true], ["desktop", 1440, 900, false]];
  await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(response => response.status)");
  for (const [label, width, height, mobile] of viewports) {
    await command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    for (const path of ["/login", "/criar-conta"]) { await open(path); await settle(); await shot(`${path.slice(1)}-${label}`, width, height); }
  }
  await command("Emulation.clearDeviceMetricsOverride", {});
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => { const form = document.querySelector('form'); form.email.value = ${JSON.stringify(email)};
    form.password.value = ${JSON.stringify(password)}; form.requestSubmit(); })()`);
  await until("Superadmin entrou para as capturas", () => evaluate("location.pathname !== '/login'"));
  const scoped = `?${primary}&competencia=2025-10`;
  const shotRoutes = ["/", "/feedback", "/feedback/administracao", "/feedback/vinculo-acompanhamento", "/vinculos", "/indicador/C1",
    "/indicadores-aps/esf-eap", "/indicadores-aps/emulti", "/indicadores-aps/indicadores-esb", "/indicadores-aps/resultado-municipal",
    "/indicadores-aps/divergencia-dados-indicadores", "/vinculo-acompanhamento/cadastro-individual", "/vinculo-acompanhamento/condicoes-saude",
    "/vinculo-acompanhamento/agendamentos", "/vinculo-acompanhamento/acompanhamento", "/vinculo-acompanhamento/avaliacao-atendimento",
    "/cidadaos-visitados", "/familias-visitadas", "/desempenho-por-microarea", "/acs", "/acs/ranking", "/acs/timeline", "/acs/tarefas",
    "/equipes", "/territorio", "/territorio/microareas", "/vigilancia/aedes", "/vigilancia/cardiovascular", "/saude-mulher", "/qualidade",
    "/gamificacao", "/insights", "/relatorios", "/relatorios/producao", "/relatorios/bpa", "/relatorios/imunizacao", "/relatorios/comparativo",
    "/relatorios/personalizados", "/imunizacao/dose-imunizante", "/upa/atendimentos-classificacao", "/saude-bucal/ceo", "/feedback/relatorio-atendimentos",
    "/administracao/gerenciar-usuarios", "/administracao/gerenciar-permissoes", "/administracao/ultimas-visualizacoes",
    "/administracao/aprovar-cadastros", "/configuracoes", "/pagina-que-nao-existe"];
  for (const [label, width, height, mobile] of viewports) {
    await command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    for (const path of shotRoutes) {
      await open(`${path}${scoped}`);
      await settle();
      await shot(`${path === "/" ? "dashboard" : path.slice(1).replaceAll("/", "__")}-${label}`, width, height);
    }
  }
  await command("Emulation.clearDeviceMetricsOverride", {});
  console.log(`PASS capturas Impeccable: ${(shotRoutes.length + 2) * viewports.length} telas em celular e desktop`);
}
