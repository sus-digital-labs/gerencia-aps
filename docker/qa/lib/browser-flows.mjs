// Fluxos no navegador com dados sintéticos: cadastro, login, telas, filtros, Deda, administração e troca de senha temporária.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, unlinkSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

export async function browserNominalFreshnessFlow(ctx, login = false) {
  const { email, password, primary, until, evaluate, see, open, click } = ctx;
  if (login) {
    await open("/login");
    await see("Use seu e-mail e senha");
    await evaluate(`(() => {
      const form = document.querySelector('form');
      form.email.value = ${JSON.stringify(email)};
      form.password.value = ${JSON.stringify(password)};
      form.requestSubmit();
    })()`);
    await see("Dashboard");
  }
  await open(`/vinculos?${primary}&competencia=2025-10`);
  await see("Acompanhamento nominal");
  await until("Tabela nominal e ação de detalhe", () => evaluate(`Boolean(
    document.querySelector('main table[aria-label="Acompanhamento nominal do vínculo"]') &&
    document.querySelector('main button[aria-label^="Ver detalhes de "]')
  )`));
  await click('main button[aria-label^="Ver detalhes de "]');
  await until("Detalhe nominal aberto", () => evaluate(`Boolean(document.querySelector('[role="dialog"]'))`));
  await see("Cadastro individual:");
  await see("Cadastro domiciliar:");
  await see("Contatos nos últimos 12 meses:");
  await click('[role="dialog"] button', "Close");
  await until("Detalhe nominal fechado", () => evaluate(`!document.querySelector('[role="dialog"]')`));
  await click('header [data-part="pec-freshness"]');
  await see("Indicadores, visitas e relatórios usam o processamento do PEC");
  await see("O processamento está");
  await see("Interrompido");
  await see("na etapa “Carga dos cadastros”");
  await see("Última rodada completa: 30/10/2025 às 00:21");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
}

export async function browserTerritorialResultFlow(ctx, login = false) {
  const { email, password, primary, until, evaluate, see, open, click, activateTab } = ctx;
  if (login) {
    await open("/login");
    await see("Use seu e-mail e senha");
    await evaluate(`(() => {
      const form = document.querySelector('form');
      form.email.value = ${JSON.stringify(email)};
      form.password.value = ${JSON.stringify(password)};
      form.requestSubmit();
    })()`);
    await see("Dashboard");
  }
  await open(`/vinculo-acompanhamento/resultado?${primary}&competencia=2025-10`);
  await see("Resultado Vínculo e Acompanhamento");
  const summary = "Detalhes por escore, percentual e equipes";
  const detail = `[...document.querySelectorAll('main details')].find(item =>
    item.querySelector('summary')?.textContent.trim() === ${JSON.stringify(summary)})`;
  let stableTicks = 0;
  await until("Detalhes do resultado abertos e estáveis", async () => {
    const state = await evaluate(`(() => { const item = ${detail};
      if (!item) return { present: false, open: false, same: false };
      const same = window.__qaResultDetails === item;
      window.__qaResultDetails = item;
      return { present: true, open: item.open, same }; })()`);
    if (!state.present) return false;
    if (!state.open) {
      await click('main details > summary', summary);
      stableTicks = 0;
      return false;
    }
    stableTicks = state.same ? stableTicks + 1 : 0;
    if (stableTicks < 8) await delay(150);
    return stableTicks >= 8;
  });
  await activateTab("Escore");
  await see("Escore consolidado");
  await activateTab("Percentual");
  await see("Denominador");
  await activateTab("Equipes");
  await until("Grade de resultados por equipe",()=>evaluate("Boolean(document.querySelector('main table[aria-label=\"Resultado por equipe\"]'))"));
}

export async function browserFlows(ctx) {
  const { origin, email, password, primary, dental, until, request, headers, api, nurseEmail, nursePassword, dentalPassword, sameUnitEmail, resetPassword, command, evaluate, see, open, click, labelledControl, activateControl, activateTab } = ctx;
  await open("/login");
  await see("Criar conta");
  await click("a", "Criar conta");
  await see("Informe seu CPF");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.cpf.value = '16899535009';
    form.email.value = 'solicitante@example.test';
    form.password.value = ${JSON.stringify(dentalPassword)};
    form.confirmation.value = ${JSON.stringify(dentalPassword)};
    form.requestSubmit();
  })()`);
  await see("Solicitação recebida");
  await see("entre em contato com o administrador do PEC do município");
  assert.equal(await evaluate(`document.querySelector('[data-part="registration-activation-notice"] svg') !== null`), true);
  assert.equal(await evaluate("document.body.innerText.includes('Solicitante sintética')"), false);
  console.log("PASS Chromium: Criar conta por CPF com resposta pública sem perfil ou unidade");
  const detail = `/indicador?code=C1&${primary}&competencia=2025-08`;
  await open(detail);
  await see("Use seu e-mail e senha");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.email.value = ${JSON.stringify(email)};
    form.password.value = ${JSON.stringify(password)};
    form.requestSubmit();
  })()`);
  await see("Detalhe do Indicador C1");
  const nominalTab = `[...document.querySelectorAll('main [role="tab"]')].find(item => item.textContent.trim() === 'Lista nominal')`;
  // A aba remonta enquanto o detalhe carrega; a prévia só vale para o componente que permanece na tela.
  let stableTicks = 0;
  await until("Detalhe do indicador estável", async () => {
    const same = await evaluate(`(() => { const tab = ${nominalTab}; if (!tab) return false;
      const same = window.__qaNominalTab === tab; window.__qaNominalTab = tab; return same; })()`);
    stableTicks = same ? stableTicks + 1 : 0;
    if (stableTicks < 8) await delay(150);
    return stableTicks >= 8;
  });
  const setField = (selector, value) => evaluate(`(() => { const field = document.querySelector(${JSON.stringify(selector)});
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const nominalBackground = () => evaluate(`${nominalTab}.style.backgroundColor`);
  const nominalInitial = await nominalBackground();
  await click('button[aria-label="Abrir o painel da Deda IA"]');
  await see("AÇÕES RÁPIDAS · ESTA TELA");
  await see("Nesta tela: Detalhe do indicador");
  assert.equal(await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--deda-dock-w').trim()"), "400px");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('aside[aria-label="Deda IA"] [role="tab"]')].map(tab => tab.textContent.trim())`), ["Conversa", "Tarefas", "Notas"]);
  await click('aside[aria-label="Deda IA"] .deda-qa', "Resumir esta tela");
  await until("Resposta da Deda com tela e origem", () => evaluate(`[...document.querySelectorAll('[data-part="deda-meta"]')].some(meta =>
    meta.textContent.includes('tela: Detalhe do indicador') && meta.textContent.includes('orientação do aplicativo'))`));
  await setField('[aria-label="Mensagem para a Deda IA"]', "Anota que preciso revisar o indicador C1 amanhã");
  await click('button[aria-label="Enviar"]');
  await see("Anotei: “preciso revisar o indicador C1 amanhã”");
  await click('aside[aria-label="Deda IA"] [role="tab"]', "Notas");
  await until("Nota salva pela conversa", () => evaluate(`[...document.querySelectorAll('[data-part="deda-note-item"]')].some(note => note.textContent.includes('preciso revisar o indicador C1 amanhã') && note.textContent.includes('Data associada'))`));
  await click('aside[aria-label="Deda IA"] [role="tab"]', "Tarefas");
  await see("Relatórios recorrentes");
  await click('aside[aria-label="Deda IA"] [role="tab"]', "Conversa");
  await click('button.deda-pill', "Correções");
  await see("SESSÃO DE CORREÇÕES · ESTA TELA");
  await see("Escolha na tela");
  const nominalSelected = await evaluate(`${nominalTab}.getAttribute('aria-selected')`);
  await click('main [role="tab"]', "Lista nominal");
  await until("Componente marcado com nota", () => evaluate(`[...document.querySelectorAll('[data-part="deda-selected"]')].some(mark => mark.textContent.trim() === '1 · Botão')
    && Boolean(document.querySelector('[aria-label="Nota sobre o componente"]'))`));
  assert.equal(await evaluate(`${nominalTab}.getAttribute('aria-selected')`), nominalSelected);
  await setField('[aria-label="Nota sobre o componente"]', "Destacar a aba da lista nominal.");
  await click('button.deda-note-save', "Salvar nota");
  await click('button[aria-label="Cor de fundo"]');
  // Paleta só com as cores do Saúde Brasil 360 (sem cor livre): Verde situação, #44B549.
  await until("Paleta de cores da identidade", () => evaluate(`document.querySelectorAll('.deda-swatches .deda-swatch').length >= 10`));
  await click('.deda-swatch[data-token="status-ok"]');
  await until("Prévia da cor de fundo", async () => await nominalBackground() === "rgb(68, 181, 73)");
  await click('button[aria-label="Desfazer ajuste"]');
  await until("Ajuste desfeito", async () => await nominalBackground() === nominalInitial);
  await click('.deda-swatch[data-token="status-ok"]');
  await until("Prévia reaplicada", async () => await nominalBackground() === "rgb(68, 181, 73)");
  await click('button[aria-label="Tipografia"]');
  await click('.deda-seg[aria-label="Tamanho"] button[data-value="24px"]');
  await until("Prévia do tamanho da fonte", () => evaluate(`${nominalTab}.style.fontSize === '24px'`));
  await see("1 · Botão ✎ · 2 ajuste(s)");
  await click('button.deda-edit-ok', "Enviar à gestão");
  await see("Pedido de edição enviado à gestão. Protocolo");
  assert.equal(await nominalBackground(), nominalInitial);
  await click('button.deda-pill', "Meus relatos");
  await until("Relato com componente e edição", () => evaluate(`[...document.querySelectorAll('[data-part="deda-relato"]')].some(item =>
    item.textContent.includes('Destacar a aba da lista nominal.') && item.textContent.includes('Cor de fundo #44B549 · Tamanho da fonte 24px'))`));
  await click('button.deda-pill', "Meus relatos");
  await click('button.deda-pill', "Fila de suporte");
  await click('[data-part="deda-fila-item"] button', "Ver prévia");
  await until("Prévia do pedido na fila da gestão", async () => await nominalBackground() === "rgb(68, 181, 73)");
  await click('[data-part="deda-fila-item"] button', "Desfazer prévia");
  assert.equal(await nominalBackground(), nominalInitial);
  await click('button.deda-pill', "Fila de suporte");
  await click('button.deda-edit-close', "Fechar");
  await see("AÇÕES RÁPIDAS · ESTA TELA");
  await click('button.deda-pill', "Suporte");
  await see("SUPORTE · ESTA TELA");
  await click('main [role="tab"]', "Lista nominal");
  await until("Componente do relato", () => evaluate(`[...document.querySelectorAll('[data-part="deda-selected"]')].some(mark => mark.textContent.trim() === '1 · Botão')`));
  await click('button.deda-note-save', "Salvar nota");
  await setField('[aria-label="Mensagem para a Deda IA"]', "A aba não mostra a lista para esta equipe.");
  await click('button[aria-label="Enviar"]');
  await see("1 · Botão ✎");
  await click('button.deda-edit-ok', "Enviar ao suporte");
  await see("Relato enviado para análise. Protocolo");
  assert.equal(await evaluate("Boolean(document.querySelector('.deda-toolbar'))"), false);
  await click('button[aria-label="Fechar Deda IA"]');
  await until("Doca fechada devolve a largura da página", () => evaluate("getComputedStyle(document.documentElement).getPropertyValue('--deda-dock-w').trim() === '0px'"));
  console.log("PASS Chromium: doca Deda IA, ações rápidas, notas, tarefas, Correções com barra do Café, Suporte, Meus relatos e fila da gestão");
  await open(`/feedback?${primary}&competencia=2025-10`);
  await until("22 cartões do Feedback", () => evaluate("document.querySelectorAll('[aria-label=\"Módulos Feedback\"] a').length === 22"))
    .catch(async error => {
      const state = await evaluate(`({path: location.pathname,
        nav: Boolean(document.querySelector('[aria-label="Módulos Feedback"]')),
        cards: document.querySelectorAll('[aria-label="Módulos Feedback"] a').length,
        appError: Boolean(document.querySelector('main [role="alert"]'))})`);
      throw new Error(`${error.message}: ${JSON.stringify(state)}`);
    });
  assert.equal(await evaluate(`[...document.querySelectorAll('[aria-label="Módulos Feedback"] a')].every(a=>a.origin===location.origin)
    && !document.querySelector('aside nav a[href^="/feedback/"]')`),true);
  // Fonte oficial Open Sans (variável, empacotada no build) carregada e aplicada pelo token --sb360-font.
  await until("Open Sans carregada para os cartões",()=>evaluate(`[...document.fonts].some(font=>font.family.replace(/["']/g,"")==="Open Sans Variable" && font.status==="loaded")
    && getComputedStyle(document.querySelector('main .feedback-card-label')).fontFamily.includes("Open Sans Variable")
    && getComputedStyle(document.body).fontFamily.includes("Open Sans Variable")
    && getComputedStyle(document.querySelector('main .feedback-card-label')).fontSize==='18px'`));
  const iconsInCards = await evaluate(`[...document.querySelectorAll('[aria-label="Módulos Feedback"] a')].flatMap(card =>
    [...card.querySelectorAll('span')].some(el=>getComputedStyle(el).maskImage.startsWith('url(')) ? [card.pathname] : [])`);
  // Cartões com ícone próprio; a ordem segue os grupos da tela e não importa aqui.
  assert.deepEqual([...iconsInCards].sort(), [
    "/feedback/administracao", "/feedback/vinculo-acompanhamento", "/feedback/indicadores-aps",
    "/feedback/gestao-cadastros", "/feedback/visitas-domiciliares", "/feedback/saude-bucal",
    "/feedback/relatorio-atendimentos", "/feedback/envio-app", "/feedback/profissionais-pec-cnes",
    "/feedback/risco-cardiovascular", "/feedback/producao", "/feedback/aedes-aegypti",
    "/feedback/bpa-e-raas", "/feedback/tria", "/feedback/bolsa-familia", "/feedback/iaf",
    "/feedback/oficinas-treinamentos", "/feedback/upa", "/feedback/caps",
  ].sort());
  const logoLoaded = await evaluate(`(() => {
    const img = document.querySelector('aside img[alt="Saúde Brasil 360"]');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  })()`);
  assert.equal(logoLoaded, true);
  const iconsCatalog = await fetch(`${origin}/assets/feedback/icons-by-route.json`);
  assert.equal(iconsCatalog.status, 200);
  const iconsCatalogJson = await iconsCatalog.json();
  assert.equal(iconsCatalogJson.dashboard.length, 19);
  assert.equal(iconsCatalogJson["visitas-domiciliares"].length, 2);
  const uniformLayout = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[aria-label="Módulos Feedback"] a')];
    const rects = cards.map(c => c.getBoundingClientRect());
    const w0 = rects[0]?.width ?? 0, h0 = rects[0]?.height ?? 0;
    const cardsUniform = rects.length === 22 && w0 > 0 && h0 > 0 && rects.every(r => Math.abs(r.width - w0) <= 1 && Math.abs(r.height - h0) <= 1);
    const icons = cards.map(c => {
      const el = [...c.querySelectorAll('span')].find(s => getComputedStyle(s).maskImage.startsWith('url(')) || c.querySelector('svg');
      return el ? el.getBoundingClientRect() : null;
    });
    const iconsUniform = icons.every(r => r && Math.abs(r.width - 44) <= 1 && Math.abs(r.height - 44) <= 1);
    return { cardsUniform, iconsUniform, w0, h0 };
  })()`);
  assert.equal(uniformLayout.cardsUniform, true, `Cards sem tamanho uniforme: ${JSON.stringify(uniformLayout)}`);
  assert.equal(uniformLayout.iconsUniform, true, `Ícones sem tamanho 44x44 uniforme: ${JSON.stringify(uniformLayout)}`);
  const sidebarIs = (path) => evaluate(`document.querySelector('aside nav a[aria-current="page"]')?.pathname===${JSON.stringify(path)}`);
  assert.equal(await sidebarIs("/feedback"),true);
  await click('main [aria-label="Módulos Feedback"] a', "Vínculo e Acompanhamento");
  await until("Vínculo destaca o menu próprio",()=>sidebarIs("/vinculos"));
  await until("Agenda usa o glifo da referência",()=>evaluate(`[...document.querySelectorAll('main nav a')].some(link=>
    link.textContent.trim()==='Agendamentos' && [...link.querySelectorAll('span')].some(el=>getComputedStyle(el).maskImage.startsWith('url(')))`));
  await click('main nav a',"Cadastro individual");
  await until("Cadastro individual mantém o caminho e recorte nativos",()=>evaluate(`location.pathname==='/vinculo-acompanhamento/cadastro-individual'
    && location.search==='?${primary}&competencia=2025-10'`));
  await until("Cadastro mantém Vínculos ativo",()=>sidebarIs("/vinculos"));
  await see("Nome social sintético 02");
  await open(`/feedback/vinculo-acompanhamento?${primary}&competencia=2025-10`);
  await click('main nav a', "Avaliação do atendimento");
  await until("Avaliação do atendimento usa a rota nativa e mantém Vínculos ativo",
    ()=>evaluate("location.pathname==='/vinculo-acompanhamento/avaliacao-atendimento'").then(onPage=>onPage && sidebarIs("/vinculos")));
  await see("CVAT-QA");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('main table tbody td')].slice(-3).map(cell=>cell.textContent.trim())`),
    ["18", "0", "0%"]);
  await open(`/vinculo-acompanhamento/avaliacao-atendimento?${primary}&competencia=2025-09`);
  await see("Sem fonte de avaliações para a equipe e a competência selecionadas.");
  await open(`/feedback/indicadores-aps?${dental}&competencia=2025-10`);
  await click('main nav a', "Divergência Dados Indicadores");
  await until("Divergência abre tela nativa com Dashboard ativo", () => evaluate(
    "location.pathname==='/indicadores-aps/divergencia-dados-indicadores'").then(onPage => onPage && sidebarIs("/")));
  await see("1 de 4 meses selecionados");
  const indicatorSelect = "main label:has(select option[value=B2]) select";
  assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(indicatorSelect)}).options].slice(1).map(option=>option.label)`),
    ["Tratamento Restaurador Atraumático", "Exodontias", "Procedimentos Odontológicos Preventivos",
      "Escovação supervisionada", "Primeira consulta", "Tratamentos concluídos"]);
  await evaluate(`(() => { const field = document.querySelector(${JSON.stringify(indicatorSelect)});
    field.value = 'B2'; field.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await see("Divergente");
  await click('main button[aria-label="Meses"]');
  const selectedMonths = ["10"];
  for (const [label, value] of [["Maio", "05"], ["Agosto", "08"], ["Setembro", "09"]]) {
    const monthInput = `${labelledControl('[role="dialog"] label', label)}?.querySelector('input')`;
    await until(`Mês disponível: ${label}`, () => evaluate(`Boolean(${monthInput})`));
    await evaluate(`${monthInput}.click()`);
    selectedMonths.push(value);
    const expectedCountText = `${selectedMonths.length} de 4 meses selecionados`;
    await until(`Mês selecionado: ${label}`, () => evaluate(`(() => {
      const params = new URLSearchParams(location.search);
      const selected = params.getAll('mes');
      return ${JSON.stringify(selectedMonths)}.every(m => selected.includes(m))
        && Boolean(${monthInput}?.checked)
        && document.body.innerText.includes(${JSON.stringify(expectedCountText)});
    })()`));
    await see(expectedCountText);
  }
  await see("4 de 4 meses selecionados");
  assert.equal(await evaluate(`[...document.querySelectorAll('[role="dialog"] input')]
    .filter(input=>input.disabled && !input.checked).length`), 8);
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await until("Quatro competências exibidas", () => evaluate("document.querySelectorAll('main table tbody tr').length === 4"));
  await command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: "/work" });
  await click('main button', "Exportar");
  const csv = await until("Arquivo CSV da divergência", () => {
    try { return readFileSync("/work/divergencia-dados-indicadores-B2-2025.csv", "utf8"); }
    catch { return false; }
  });
  assert.match(csv, /"2025-10".*;"100";"75";"25";"Divergente"/);
  assert.match(csv, /"2025-05".*;"";"";"";"PEC e Siaps pendentes"/);
  unlinkSync("/work/divergencia-dados-indicadores-B2-2025.csv");
  console.log("PASS Chromium: cartão de divergências, filtros, menu ativo e CSV");
  await open("/feedback/upa?cnes=9900003&competencia=2025-10");
  await click('main nav a', "Atendimentos classificação");
  await until("Atendimentos classificação mantém Relatórios ativo",()=>sidebarIs("/relatorios"));
  await until("Colunas de classificação diária",()=>evaluate("Boolean(document.querySelector('main table[aria-label=\"Classificação por dia\"] tbody td'))"));
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('main table th')].map(cell=>cell.textContent.trim())`),
    ["Dia","Alta","Intermediária","Baixa","Não aguda","Sem classificação","Total do dia"]);
  await activateTab("Espera");
  await until("Espera calculada no prontuário sintético",()=>evaluate("document.querySelector('main table tbody tr td:last-child')?.textContent==='20'"));
  await activateTab("Classificação");
  await see("URGENTE");
  await activateTab("Mês");
  await see("09/2025");
  await open("/feedback/saude-bucal?cnes=9900005&competencia=2025-10");
  await click('main nav a', "CEO");
  await until("CEO abre tela nativa com Dashboard ativo", () => evaluate(
    "location.pathname==='/saude-bucal/ceo'").then(onPage => onPage && sidebarIs("/")));
  await until("Produção do CEO", () => evaluate("Boolean(document.querySelector('main table[aria-label=\"Produção do CEO\"] tbody td'))"));
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('main table th')].map(cell=>cell.textContent.trim())`),
    ["Sequência","Procedimento","CBO","Quantidade"]);
  assert.equal(await evaluate("document.querySelectorAll('main table tbody tr').length"), 5);
  await activateTab("Meta");
  await see("Procedimentos básicos");
  await see("4 procedimentos básicos sem essa marcação ficaram fora da meta.");
  await see("5 procedimentos odontológicos usam códigos fora da lista da portaria");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('main table tbody tr')].map(row=>[...row.cells].slice(0,3).map(cell=>cell.textContent.trim()))`),
    [["Procedimentos básicos","80","5"],["Periodontia","60","2"],["Endodontia","35","0"],["Cirurgia oral","80","1"]]);
  await activateTab("Por Profissional");
  await see("Dentista CEO sintético");
  assert.equal(await evaluate("document.querySelector('main table tbody tr td:last-child')?.textContent"), "17");
  console.log("PASS Chromium: cartão CEO, Produção, Meta, Por Profissional e menu ativo");
  const nativeSidebar = {
    "administracao":"/configuracoes","indicadores-aps":"/","gestao-cadastros":"/qualidade","visitas-domiciliares":"/acs",
    "saude-bucal":"/","relatorio-atendimentos":"/relatorios","envio-app":"/acs","imunizacao":"/relatorios",
    "profissionais-pec-cnes":"/equipes","risco-cardiovascular":"/vigilancia","producao":"/relatorios","aedes-aegypti":"/vigilancia",
    "bpa-e-raas":"/relatorios","tria":"/insights","bolsa-familia":"/vinculos","iaf":"/feedback","pse":"/relatorios",
    "oficinas-treinamentos":"/feedback","upa":"/relatorios","caps":"/relatorios",
  };
  for(const [module,path] of Object.entries(nativeSidebar)) {
    await open(`/feedback/${module}?${primary}&competencia=2025-10`);
    await until(`Menu nativo destacado em ${module}`,()=>sidebarIs(path));
  }
  await open(`/feedback?${primary}&competencia=2025-10`);
  await click('main [aria-label="Módulos Feedback"] a', "Visitas domiciliares");
  await click('main a', "Cidadãos Visitados");
  await see("Nome social sintético 02");
  await see("Inconsistência cadastral");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('main table thead button')].map(el => el.textContent.trim().replace(/ [↑↓]$/, ''))"), ["Nome","Nascimento","Idade","Mãe","MA"]);
  await click('main button[aria-label="Detalhes de Nome social sintético 02"]');
  await see("Última tentativa registrada");
  await see("Registros assistenciais");
  await click('[role="tab"]',"Mapa");
  await until("Grade local de visitas", () => evaluate("Boolean(document.querySelector('[aria-label=\"Mapa em grade de pessoas\"]'))"));
  await click('[role="tab"]',"Resultado");
  await see("A visitar/dia = pessoas sem visita realizada");
  await see("Cobertura");
  await open(`/familias-visitadas?${primary}&competencia=2025-10`);
  await see("Responsável familiar");
  await see("Registro sintético 01");
  await open(`/vinculo-acompanhamento/acompanhamento?${primary}&competencia=2025-10`);
  await see("Nome social sintético 02");
  await click('[role="tab"]',"Percentual");
  await see("Numerador");
  await click('[role="tab"]',"Escore");
  await see("Abrir resultado de Vínculo e Acompanhamento");
  assert.equal(await evaluate("Object.values(localStorage).some(value => value.includes('Nome social sintético'))"),false);
  console.log("PASS Chromium: Feedback, cidadãos, famílias, mapa, resultados e acompanhamento");
  const feedbackScreens=[
    ["/feedback/relatorio-atendimentos","Relatório atendimentos"],
    ["/vinculo-acompanhamento/agendamentos","Agendamentos"],
    ["/atendimentos-pessoa","Atendimentos pessoa"],
    ["/vinculo-acompanhamento/condicoes-saude","Condições Saúde"],
    ["/vinculo-acompanhamento/cadastro-individual","Cadastro individual"],
    ["/administracao/estabelecimentos-equipes-servicos","Estabelecimentos, Equipes e Serviços"],
    ["/administracao/microareas-distritos","Microáreas e Distritos"],
    ["/imunizacao/dose-imunizante","Dose Imunizante"],
    ["/imunizacao/campanha-gripe","Campanha gripe"],
    ["/bolsa-familia/criancas-mulheres","Crianças e mulheres"],
    ["/bolsa-familia/gestantes","Gestantes"],
    ["/administracao/profissionais-lotacoes","Profissionais e Lotações"],
    ["/administracao/escolas","Escolas"],
    ["/feedback/pse","PSE"],
    ["/feedback/envio-app","Envio APP ACS PEC"],
    ["/procedimentos","Procedimentos"],
    ["/feedback/tria","Insegurança alimentar"],
    ["/aedes-aegypti/equipe/acs","Aedes aegypti"],
    ["/risco-cardiovascular/equipe/acs","Risco Cardiovascular"],
  ];
  for(const [url,title] of feedbackScreens) {
    await open(`${url}?${primary}&competencia=2025-10`);
    await until(`Grade visível em ${url}`,()=>evaluate(`[...document.querySelectorAll('main table')].some(t=>t.getAttribute('aria-label')===${JSON.stringify(title)} && t.tBodies[0]?.rows[0]?.cells.length>1)`));
  }
  await open(`/atendimentos-pessoa?${primary}&competencia=2025-10`);
  await click('main button[aria-label^="Outros atendimentos de"]');
  await see("12/10/2025 às 10:30");
  await open(`/administracao/microareas-distritos?${primary}&competencia=2025-10`);
  await until("Ação da microárea disponível",()=>evaluate("Boolean(document.querySelector('main a[href*=\"microarea=01\"]'))"));
  await click('main a[href*="microarea=01"]');
  await until("Cadastro individual filtrado pela microárea",()=>evaluate("document.querySelector('main input[pattern]')?.value==='01'"));
  await browserTerritorialResultFlow(ctx);
  await open("/administracao/importar-dados");
  await see("Importar CSV público");
  await see("Importar complementos JSON");
  await open(`/vinculo-acompanhamento/cadastro-individual?${primary}&competencia=2025-10`);
  await click('[role="tab"]',"Mapa");
  // Singular ou plural conforme a contagem sintética ("1 domicílio com coordenadas").
  await until("Mapa com domicílios localizados", () => evaluate(`/domicílios? com coordenadas/i.test(document.body.innerText)`));
  await click('[role="tab"]',"Percentual");
  await see("Com CI e CDT");
  await click('[role="tab"]',"Escore");
  await see("Índice cadastral gerencial");
  await open(`/indicadores-aps/resultado-municipal?${primary}&competencia=2025-10`);
  await see("Resultado Indicadores Qualidade");
  await activateTab("Por Indicador");
  await until("Série por competência selecionada",()=>evaluate("Boolean(document.querySelector('main [role=tabpanel][data-state=active] table'))"));
  await activateTab("Ranking");
  await see("Ordem pela classificação local");
  await activateTab("Boas Práticas");
  await see("Abrir evidências do indicador");
  for(const [url,title] of [
    ["/indicadores-aps/esf-eap","eSF / eAP"],["/indicadores-aps/emulti","eMulti"],["/indicadores-aps/indicadores-esb","eSB"],
    ["/administracao/gerenciar-usuarios","Gerenciar usuários"],["/administracao/ultimas-visualizacoes","Últimas visualizações"],
    ["/administracao/gerenciar-permissoes","Gerenciar permissões"],["/administracao/ultima-sincronizacao","Última sincronização"],
  ]) {
    await open(url);
    await until(`Título visível em ${url}`,()=>evaluate(`[...document.querySelectorAll('main h1')].some(h=>h.textContent.trim()===${JSON.stringify(title)})`));
  }
  await open("/administracao/gerenciar-usuarios");
  await see("Informar pelo WhatsApp?");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('main table thead th')].map(th => th.textContent.trim())"), [
    "CPF", "Nome", "Função", "Status", "Senha temporária", "Informar pelo WhatsApp?", "Ações",
  ]);
  await until("Botões inline de gerenciamento de usuários", () => evaluate(`Boolean(
    [...document.querySelectorAll('main button')].some(b => b.textContent.includes('Novo usuário')) &&
    [...document.querySelectorAll('main button')].some(b => b.textContent.trim() === 'Salvar')
  )`));
  await open("/administracao/gerenciar-permissoes");
  await see("Permissões por perfil (RBAC)");
  await until("16 perfis RBAC exibidos em Gerenciar permissões", () => evaluate("document.querySelectorAll('[aria-label=\"Perfis RBAC\"] details').length === 16"));
  await see("Salvar permissões");
  console.log("PASS Chromium: grades Feedback, Cadastro Individual, Indicadores APS, Gerenciar Usuários e Matriz RBAC");
  await open(detail);
  await see("Detalhe do Indicador C1");
  await see("50%");
  await click('[role="tab"]', "Lista nominal");
  await see("Nome social sintético 02");
  await click('[role="combobox"][aria-label="Mês"]');
  await activateControl('[role="option"]',"Setembro");
  await until("Filtro conserva o indicador e atualiza a competência", () => evaluate(`(() => {
    const params = new URLSearchParams(location.search);
    return params.get('code') === 'C1' && params.get('competencia') === '2025-09';
  })()`));
  await see("Fonte bloqueada pelo contrato de dados");
  await click('[role="tab"]', "Visão Geral");
  await until("Cartão C1 indica bloqueio no mês escolhido", () =>
    evaluate("Boolean(document.querySelector('[data-indicator-code=C1][data-pec-status=BLOCKED_BY_DATA_CONTRACT]'))"));
  await open(`/indicador/B2?${dental}&competencia=2025-10`);
  await see("Detalhe do Indicador B2");
  await click('[role="tab"]', "Lista nominal");
  await see("Registro sintético 03");
  await open(`/indicador/CVAT4?${primary}&competencia=2025-10`);
  await see("Detalhe do Indicador CVAT4");
  await click('[role="tab"]', "Lista nominal");
  await see("Registro sintético 03");
  await browserNominalFreshnessFlow(ctx);
  for (const removedRoute of ["/nominais", "/nominal"]) {
    await open(removedRoute);
    await see("Tela não encontrada");
  }
  await open(`/vinculo-acompanhamento/cadastro-individual?${primary}&competencia=2025-10`);
  await see("Nome social sintético 02");
  await click('[role="combobox"][aria-label="Unidade"]');
  await activateControl('[role="option"]', "Unidade sintética B");
  await see("Registro sintético 53");
  await open(`/equipes?${primary}`);
  await see("Equipe sintética Multi");
  assert.equal(await evaluate("document.body.innerText.includes('Equipe inativa')"), false);
  assert.equal(await evaluate(`(() => {
    const expected = [
      "Dashboard", "Vínculos e acompanhamento", "Gestão ACS", "Território", "Vigilância", "Relatórios",
      "Saúde da Mulher", "Análises de saúde", "Qualidade de Dados", "Gamificação", "Equipes", "Configurações",
    ];
    const navLinks = [...document.querySelectorAll('aside nav a')];
    return expected.every(label => navLinks.some(link => link.textContent.includes(label)))
      && !navLinks.some(link => link.textContent.includes('Lista nominal'))
      && !document.querySelector('a[href^="/nominais"], a[href^="/nominal"]');
  })()`), true);

  await open("/configuracoes");
  await click('[role="tab"]', "Usuários e permissões");
  await see("Solicitante sintética");
  await click("label", "Confirmei a identidade e o e-mail deste solicitante.");
  await click("button", "Ativar conta");
  await until("Conta da solicitante ativada no navegador", () => evaluate("!document.body.innerText.includes('Aguardando confirmação de identidade')"));
  console.log("PASS Chromium: aprovação administrativa após confirmação de identidade");
  await open(`/acs?${primary}&competencia=2025-10`);
  await see("Defina os filtros e clique em Buscar");
  assert.equal(await evaluate("Boolean(document.querySelector('[aria-label=\"Cidadãos visitados\"]'))"), false);
  assert.equal(await evaluate("performance.getEntriesByType('resource').some(entry => entry.name.includes('/api/local/acs/timeline'))"), false);
  assert.equal(await evaluate("document.body.innerText.includes('Última visita ACS/TACS')"), false);
  await click("button", "Buscar");
  await see("Cidadãos Visitados");
  assert.equal(await evaluate("document.body.innerText.includes('Responsável sintético')"), false);
  await click("button", "Expandir");
  await see("Responsável sintético");
  await see("Manhã");
  await click("button", "Recolher");
  const acsTabs = ["Visitas", "Busca ativa", "Mapa", "Produção", "ACS com visitas", "Tarefas", "Desempenho", "Histórico", "Comparativo", "Auditoria", "Metas"];
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('main [role=tab]')).map(tab => tab.textContent.trim())"), acsTabs);
  assert.equal(await evaluate("document.querySelector('main [role=tab][aria-selected=true]')?.textContent.trim()"), "Visitas");
  await see("ACS sintético");
  for (const [tab, expected] of [
    ["Busca ativa", "Busca ativa territorial consolidada"],
    ["Mapa", "6 visitas em 1 célula"], ["Produção", "Produção por ACS"],
    ["ACS com visitas", "Ver desempenho"], ["Desempenho", "Selecione um ACS para consultar o desempenho"],
    ["Histórico", "Defina os filtros e clique em Buscar"], ["Comparativo", "Comparativo de visitas"],
    ["Auditoria", "Profissionais ACS e TACS"], ["Metas", "Nova meta da equipe"],
  ]) {
    await click('[role="tab"]', tab);
    await see(expected);
  }
  await click('button', "Criar meta padrão da equipe");
  await see("Meta mensal padrão de visitas realizadas");
  await click('button', "Excluir");
  // Exclusão destrutiva pede confirmação (DESIGN.md: botão destrutivo sempre com confirmação).
  await click('[role="alertdialog"] button', "Excluir meta");
  await until("Meta excluída na interface", () => evaluate("!document.body.innerText.includes('Meta mensal padrão de visitas realizadas')"));
  await click('[role="tab"]', "Tarefas");
  await until("Tarefas preserva a unidade e a competência", () => evaluate(`(() => {
    const params = new URLSearchParams(location.search);
    return params.get('aba') === 'tarefas' && params.get('cnes') === '9900001' && params.get('competencia') === '2025-10';
  })()`));
  await click('[role="tab"]', "Visitas");
  await see("Defina os filtros e clique em Buscar");
  console.log("PASS Chromium: dez abas de Gestão ACS, padrão Visitas, mapa agregado e recorte preservado");

  const screens = [
    [["/", "/dashboard"], "Saúde Brasil 360"],
    [["/acs"], "Gestão de ACS"], [["/acs/ranking"], "Ranking dos ACS"],
    [["/acs/timeline"], "Histórico de visitas"], [["/acs/tarefas"], "Tarefas Pendentes"],
    [["/territorio", "/territory-mapping"], "Mapeamento de Território"],
    [["/territorio/remapeamento", "/territory-remapping"], "Remapeamento Territorial"],
    [["/territorio/microareas"], "Mapeamento de Microáreas ACS"], [["/territorio/remapeamento-inteligente"], "Remapeamento Inteligente"],
    [["/vigilancia"], "Vigilância"], [["/vigilancia/aedes"], "Vigilância Aedes aegypti"],
    [["/vigilancia/cardiovascular"], "Risco Cardiovascular"], [["/saude-mulher"], "Saúde da Mulher"],
    [["/relatorios", "/reports"], "Central de Relatórios"],
    [["/relatorios/bpa", "/reports/bpa"], "Conferência de produção para BPA"],
    [["/relatorios/producao", "/reports/production"], "Produção da atenção primária"],
    [["/relatorios/ras", "/reports/ras"], "Resumo de atendimentos · RAS"],
    [["/relatorios/imunizacao", "/reports/immunization"], "Imunização"],
    [["/relatorios/customizados", "/relatorios/personalizados", "/reports/custom"], "Relatórios personalizados"],
    [["/relatorios/comparativo"], "Comparativo"], [["/relatorios/incidencia"], "Incidência · Registros observados"],
    [["/qualidade", "/data-quality"], "Qualidade de Dados"], [["/gamificacao", "/gamification"], "Gamificação"],
    [["/equipes", "/teams"], "Equipes de Saúde"], [["/configuracoes", "/settings"], "Configurações"],
    [["/insights", "/health-insights"], "Análises de saúde"],
    [["/indicador/C1", "/indicator/C1"], "Detalhe do Indicador C1"],
    [["/vinculos", "/cvat"], "Vínculos e Acompanhamento Territorial"],
  ];
  const activeMenu = { "/reports/bpa": "BPA", "/territory-remapping": "Remapeamento", "/health-insights": "Análises de saúde" };
  for (const [paths, heading] of screens) {
    for (const path of paths) {
      await open(`${path}?${primary}&competencia=2025-10`);
      await until(`Página ${path}: ${heading}`, () => evaluate(`location.pathname === ${JSON.stringify(path)} &&
        Array.from(document.querySelectorAll('main h1, main h2, main h3, main [role="heading"]')).some(el => el.textContent.trim() === ${JSON.stringify(heading)})`));
      if (activeMenu[path]) {
        assert.equal(await evaluate(`document.querySelector('aside nav a[aria-current="page"]')?.textContent.includes(${JSON.stringify(activeMenu[path])})`), true, path);
      }
    }
  }
  await open("/pagina-que-nao-existe");
  await see("Tela não encontrada");
  await click("button, a", "Ir para a tela inicial");
  await until("A página 404 retorna ao Dashboard", () => evaluate("location.pathname === '/' && document.querySelector('main h1')?.textContent === 'Saúde Brasil 360'"));
  console.log(`PASS Chromium: ${screens.reduce((count, [paths]) => count + paths.length, 0)} rotas e retorno da página 404`);

  // Fluxos de navegador C2-C7 (Cenário A 2026-08, filtros, paginação C6, CSV seguro, eAP 76, Cenário B 2026-09 e Deda)
  const c27Esf = "cnes=9900007&ine=9900000005";
  const c27Eap = "cnes=9900007&ine=9900000006";
  await command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: "/work" });
  const readDownloadedCsv = async (filename) => {
    const content = await until(`Arquivo CSV ${filename}`, () => {
      try { return readFileSync(`/work/${filename}`, "utf8"); }
      catch { return false; }
    });
    unlinkSync(`/work/${filename}`);
    return content;
  };

  await open(`/indicador/C2?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C2");
  await see("60%");
  await click('main [role="tab"]', "Lista nominal");
  await see("C2 Crianca Completa");
  await see("C2 Crianca Em Curso");
  await click("main button", "Exportar CSV");
  const c2Csv = await readDownloadedCsv("contribuicoes-c2-9900000005-2026-08.csv");
  assert(c2Csv.startsWith("\uFEFF"), "CSV C2 deve conter BOM");
  assert(c2Csv.includes("\"'=1+1\""), "CSV C2 deve escapar fórmula =1+1");

  await open(`/indicador/C3?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C3");
  await click('main [role="tab"]', "Lista nominal");
  await see("C3 Gestante Completa");
  await see("C3 Gestante IG Sem DUM");
  assert.equal(await evaluate("document.body.innerText.includes('C3 Gestante Aborto Excl')"), false);

  await open(`/indicador/C4?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C4");
  await see("50%");
  await click('main [role="tab"]', "Lista nominal");
  await see("C4 C6 Diabetes Idoso Comp");
  await click("main button", "Exportar CSV");
  const c4Csv = await readDownloadedCsv("contribuicoes-c4-9900000005-2026-08.csv");
  assert(c4Csv.includes("\"'\n=1+1\""), "CSV C4 deve escapar fórmula com quebra de linha inicial");

  await open(`/indicador/C5?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C5");
  await click('main [role="tab"]', "Lista nominal");
  await see("C4 C5 C6 Borda ACS");

  await open(`/indicador/C6?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C6");
  await click('main [role="tab"]', "Lista nominal");
  await see("Exibindo 50 de 52 registro(s)");
  await click("main button", "Próxima");
  await see("Exibindo 2 de 52 registro(s)");
  await click("main button", "Anterior");
  await see("Exibindo 50 de 52 registro(s)");

  await open(`/indicador/C7?${c27Esf}&competencia=2026-08`);
  await see("Detalhe do Indicador C7");
  await see("Composição ponderada por prática (C7)");
  await click('main [role="tab"]', "Lista nominal");
  await see("Totais por prática no recorte:");
  await see("Exibindo 8 de 8 registro(s)");
  await click("main button", "Exportar CSV");
  const c7Csv = await readDownloadedCsv("contribuicoes-c7-9900000005-2026-08.csv");
  assert(c7Csv.startsWith("\uFEFF"), "CSV C7 deve conter BOM");
  const c7Lines = c7Csv.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  const parseCsvRow = (line) => line.split(";").map(cell => cell.replace(/^"|"$/g, "").replace(/""/g, "\""));
  const c7Header = parseCsvRow(c7Lines[0]);
  assert.deepEqual(c7Header, [
    "Cidadão", "Nome da mãe", "Nascimento", "Idade", "Microárea", "Prioritário",
    "Preventivo (25–64a)", "Vacina HPV (9–14a)", "Saúde sexual (14–69a)", "Mamografia (50–69a)",
    "Situação", "Numerador", "Denominador",
  ]);
  const c7Rows = c7Lines.slice(1).map(parseCsvRow);
  assert.equal(c7Rows.length, 8, "CSV C7 completo deve conter 8 registros");
  for (const [colIdx, expEligible, expMet] of [[6, 7, 2], [7, 1, 1], [8, 8, 1], [9, 2, 1]]) {
    const eligible = c7Rows.filter(cols => cols[colIdx] !== "Não aplicável");
    const met = eligible.filter(cols => cols[colIdx] === "Em dia");
    assert.equal(eligible.length, expEligible, `CSV C7 coluna ${c7Header[colIdx]} elegíveis`);
    assert.equal(met.length, expMet, `CSV C7 coluna ${c7Header[colIdx]} em dia`);
  }
  const c7Csv211 = c7Rows.find(cols => cols[0] === "C7 Mulher 55a HPV60m Mam");
  assert.deepEqual(c7Csv211?.slice(-2), ["3", "3"]);
  const c7Csv214 = c7Rows.find(cols => cols[0] === "C7 Mulher 58a Autocoleta");
  assert.deepEqual(c7Csv214?.slice(-2), ["1", "3"]);
  await click('main [role="tab"]', "Visão Geral");
  await see("Composição ponderada por prática (C7)");
  await click("main table tbody tr:first-child button", "Ver na lista");
  await see("Totais por prática no recorte:");
  await setField('main input[placeholder*="Nome do cidadão"]', "Autocoleta");
  await click("main button", "Filtrar lista");
  await see("C7 Mulher 58a Autocoleta");
  await see("Exibindo 1 de 1 registro(s)");

  // eAP 76: indicação visual e CSV de crédito normativo sem visita
  await open(`/indicador/C2?${c27Eap}&competencia=2026-08`);
  await see("Detalhe do Indicador C2");
  await click('main [role="tab"]', "Lista nominal");
  await see("Equipe eAP (tipo 76): as práticas de visita recebem crédito normativo integral");
  await see("Crédito eAP");
  await click("main button", "Exportar CSV");
  const eapCsv = await readDownloadedCsv("contribuicoes-c2-9900000006-2026-08.csv");
  assert(eapCsv.includes("Crédito normativo eAP (sem visita)"), "CSV eAP deve identificar crédito normativo sem visita");

  // Cenário B no browser: 2026-09 insuficiente bloqueia aba nominal em indicator.tsx e exibe PecErrorNotice em nominal.tsx (412)
  await open(`/indicador/C7?${c27Esf}&competencia=2026-09`);
  await see("Evidência parcial");
  assert.equal(await evaluate(`document.querySelector('[data-indicator-code="C7"]')?.innerText.includes('—')`), true);
  assert.equal(await evaluate(`document.querySelector('[data-indicator-code="C7"]')?.innerText.includes('0%')`), false);
  await click('main [role="tab"]', "Lista nominal");
  await see("Evidência ou janela da fonte insuficiente");
  assert.equal(await evaluate("Boolean(document.querySelector('main table'))"), false);

  await open(`/vigilancia/cardiovascular?${c27Esf}&competencia=2026-09`);
  await see("Evidência parcial");
  await see("Evidência ou janela da fonte insuficiente");
  assert.equal(await evaluate("Boolean(document.querySelector('main table'))"), false);

  // Deda pergunta sintética "Como exporto o relatório de produção?" no navegador (sem falso positivo com histórico anterior)
  await open(`/relatorios/producao?${c27Esf}&competencia=2026-08`);
  await click('button[aria-label="Abrir o painel da Deda IA"]');
  await see("Nesta tela: Relatórios");
  await until("Doca Deda estabilizada e conversa prévia carregada", () => evaluate(`(() => {
    const dock = document.querySelector('aside[aria-label="Deda IA"]');
    if (!dock) return false;
    const tx = new DOMMatrixReadOnly(getComputedStyle(dock).transform).m41;
    return Math.abs(tx) < 0.5 && document.querySelectorAll('[data-part="deda-reply"]').length >= 2;
  })()`));
  await click('button[aria-label="Nova conversa; a anterior fica gravada"]');
  await until("Nova conversa Deda pronta", () => evaluate("document.querySelectorAll('[data-part=\"deda-reply\"]').length === 0"));
  const beforeReplies = await evaluate("document.querySelectorAll('[data-part=\"deda-reply\"]').length");
  await setField('[aria-label="Mensagem para a Deda IA"]', "Como exporto o relatório de produção?");
  await click('button[aria-label="Enviar"]');
  await until("Resposta Deda sobre relatório de produção no browser", () => evaluate(`(() => {
    const replies = [...document.querySelectorAll('[data-part="deda-reply"]')];
    if (replies.length <= ${beforeReplies}) return false;
    const lastReply = replies.at(-1);
    const last = lastReply?.textContent ?? '';
    const links = [...(lastReply?.querySelectorAll('[data-part="deda-links"] a') ?? [])].map(a => a.getAttribute('href') ?? '');
    return /Relatórios.*Produção|Produção/i.test(last)
      && links.some(href => href.includes('/relatorios/producao') && href.includes('cnes=9900007') && href.includes('ine=9900000005'))
      && !/\\/srv\\/|postgres|qwen|glm|z\\.ai/i.test(last);
  })()`));
  await click('button[aria-label="Fechar Deda IA"]');
  await until("Doca fechada após Deda produção", () => evaluate("getComputedStyle(document.documentElement).getPropertyValue('--deda-dock-w').trim() === '0px'"));
  console.log("PASS Chromium: C2-C7 (Cenário A, paginação C6, C7 ponderado + CSV, CSV seguro, eAP 76, Cenário B 412 UI e Deda produção)");

  // Fases 2-6: Dois eixos /vinculos, ?tab=nominal + quadrimestre, /acs/busca-ativa, /qualidade, odonto gestantes, financeiro e admin
  await open(`/vinculos?${primary}&competencia=2025-10`);
  await see("Classificação em dois eixos");
  await see("Eixo A");
  await see("Eixo B");

  await open(`/indicador/C3?${c27Esf}&competencia=2026-08&tab=nominal`);
  await see("Estágio da coorte");
  await click('main [role="tab"]', "Visão Geral");
  await click("main button", "Quadrimestre");
  await see("2º Quadrimestre de 2026");

  await open("/acs/busca-ativa");
  await see("Busca ativa territorial consolidada");

  await open(`/saude-bucal/gestantes?${c27Esf}&competencia=2026-08`);
  await see("Saúde Bucal · Gestantes (recorte C3)");

  await open(`/indicadores-aps/resumo-financeiro?${c27Esf}&competencia=2026-08`);
  await see("Estimativa em R$ bloqueada por ausência de parâmetros financeiros oficiais");

  await open("/administracao/atencao");
  await see("Atenção Operacional");
  await open("/administracao/brasao");
  await see("Alterar Brasão Municipal");
  await open("/administracao/sistemas-externos");
  await see("Sistemas Externos e Integrações");

  await open("/qualidade");
  await see("Qualidade de Dados");
  await see("Pós-óbito");
  await see("Calculadora");

  // Verificação mobile 375x812 (sem overflow horizontal)
  await command("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  for (const mobilePath of [
    "/acs/busca-ativa",
    `/vinculos?${primary}&competencia=2025-10`,
    "/qualidade",
    `/indicadores-aps/resumo-financeiro?${c27Esf}&competencia=2026-08`,
  ]) {
    await open(mobilePath);
    await until(`Mobile sem carregamento pendente em ${mobilePath}`, () => evaluate("Boolean(document.querySelector('main'))"));
    const noOverflow = await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2");
    assert.equal(noOverflow, true, `Overflow horizontal detectado em mobile 375px na rota ${mobilePath}`);
  }
  await command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await open(`/relatorios/producao?${c27Esf}&competencia=2026-08`);
  console.log("PASS Chromium: rotas Fases 2-6 desktop + mobile (375x812 sem overflow)");

  await see("Superadmin");
  await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Superadmin')).focus()");
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await see("Sair");
  await click('[role="menuitem"]', "Sair");
  await see("Use seu e-mail e senha");
  await open(detail);
  await see("Use seu e-mail e senha");
  const logout = await request("/api/local/auth/logout", { method: "POST", headers: { ...headers, origin } });
  assert.equal(logout.status, 204);
  assert.equal((await api("directory")).status, 401);
  console.log("PASS Chromium: login, detalhe → lista nominal, paginação, troca de recorte, equipes e logout");
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.email.value = ${JSON.stringify(nurseEmail)};
    form.password.value = ${JSON.stringify(nursePassword)};
    form.requestSubmit();
  })()`);
  await see("Cidadãos Visitados");
  assert.equal(await evaluate("location.pathname"), "/acs");
  await until("Filtros de visita carregados para a enfermeira", () => evaluate(
    "Boolean(document.querySelector('main select') && document.querySelector('main input[type=date]'))"));
  assert.equal(await evaluate("document.querySelector('main select').disabled"), true);
  assert.equal(await evaluate("document.querySelector('main input[type=date]').value === new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Bahia'}).format(new Date())"), true);
  assert.equal(await evaluate("document.querySelector('main select').value"), "9900001");
  console.log("PASS Chromium: enfermeira abre ACS com unidade fixa e busca automática do dia");
  await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(response => response.status)");
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.email.value = ${JSON.stringify(sameUnitEmail)};
    form.password.value = ${JSON.stringify(resetPassword)};
    form.requestSubmit();
  })()`);
  await see("Crie sua nova senha");
  assert.equal(await evaluate("location.pathname"), "/trocar-senha");
  const browserOwnPassword = randomBytes(24).toString("hex");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.newPassword.value = ${JSON.stringify(browserOwnPassword)};
    form.confirmPassword.value = ${JSON.stringify(browserOwnPassword)};
    form.requestSubmit();
  })()`);
  await until("Saiu da troca de senha", () => evaluate("location.pathname !== '/trocar-senha'"));
  await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(response => response.status)");
  await open("/login");
  await see("Use seu e-mail e senha");
  await evaluate(`(() => {
    const form = document.querySelector('form');
    form.email.value = ${JSON.stringify(sameUnitEmail)};
    form.password.value = ${JSON.stringify(browserOwnPassword)};
    form.requestSubmit();
  })()`);
  await until("Novo login com a senha própria", () => evaluate("location.pathname !== '/login'"));
  await delay(500);
  assert.notEqual(await evaluate("location.pathname"), "/trocar-senha");
  console.log("PASS Chromium: senha temporária abre Crie sua nova senha, segue para o painel e o login seguinte não pede outra troca");
}
