import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import pg from "pg";
import { buildOperatorVerifier } from "../../apps/backend/local/operator-auth.ts";
import { browserFlows, browserNominalFreshnessFlow, browserTerritorialResultFlow } from "./lib/browser-flows.mjs";
import { careC2C7Checks, dedaModelRuntimeChecks } from "./lib/care-c2-c7.mjs";
import { openChromium } from "./lib/chromium.mjs";
import { migrationChecks } from "./lib/migrations.mjs";
import { progressiveChecks } from "./lib/progressive.mjs";
import { origin, proxyHost, request, startApp, stopApp, until } from "./lib/harness.mjs";
import { captureShots } from "./lib/shots.mjs";
import { labVitals } from "./lib/vitals.mjs";

const email = "operador@example.test";
const password = randomBytes(24).toString("hex");
const primary = "cnes=9900001&ine=9900000001";
const dental = "cnes=9900002&ine=9900000002";
const multi = "cnes=9900002&ine=9900000003";
const teams = "9900000001,9900000002,9900000003,9900000006,9900000005";
const secret = "/run/secrets/";
writeFileSync(`${secret}pec_password`, process.env.SUS_FIXTURE_PEC_PASSWORD, { mode: 0o600 });
writeFileSync(`${secret}email`, email, { mode: 0o600 });
writeFileSync(`${secret}password`, password, { mode: 0o600 });
const verifier = await buildOperatorVerifier(`${secret}email`, `${secret}password`);
writeFileSync(`${secret}operator_login`, JSON.stringify(verifier), { mode: 0o600 });

function login(loginPassword, source = origin) {
  return request("/api/local/auth/login", {
    method: "POST", headers: { origin: source, "content-type": "application/json" },
    body: JSON.stringify({ email, password: loginPassword }),
  });
}

let app = startApp();
let browser;
let socket;
try {
  await until("Prontidão do PEC sintético", async () => (await request("/readyz")).ok);
  assert.equal((await request("/healthz")).status, 200);
  assert.equal((await request("/vinculos")).status, 302);
  for (const resource of ["directory", "indicators", "roster", "contributions"]) {
    assert.equal((await request(`/api/local/${resource}`)).status, 401);
  }
  assert.equal((await login("fixture-rejeitada")).status, 401);
  assert.equal((await login(password, "https://example.test")).status, 403);
  const session = await login(password);
  assert.equal(session.status, 204);
  const setCookie = session.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const headers = { cookie: setCookie.split(";")[0] };
  const api = (path, query) => request(`/api/local/${path}${query ? `?${query}` : ""}`, { headers });
  async function json(path, query) {
    const response = await api(path, query);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  }

  if (process.env.SUS_QA_BROWSER_FOCUS === "migration") {
    await migrationChecks(headers.cookie);
  } else if (process.env.SUS_QA_BROWSER_FOCUS === "nominal-freshness") {
    const cdp = await openChromium();
    ({ browser, socket } = cdp);
    await browserNominalFreshnessFlow({ ...cdp, email, password, primary, until }, true);
    console.log("PASS Chromium focado: acompanhamento nominal, fechamento do detalhe e selo de atualidade");
  } else if (process.env.SUS_QA_BROWSER_FOCUS === "territorial-result") {
    const cdp = await openChromium();
    ({ browser, socket } = cdp);
    await browserTerritorialResultFlow({ ...cdp, email, password, primary, until }, true);
    console.log("PASS Chromium focado: resultado de vínculo, Escore, Percentual e Equipes");
  } else {

  const nurseEmail = "enfermeira@example.test";
  let nursePassword = randomBytes(24).toString("hex");
  const created = await request("/api/local/users", {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ name: "Teste", email: nurseEmail, password: nursePassword, profession: "Enfermeira", cnes: "9900001" }),
  });
  assert.equal(created.status, 200);
  assert.equal(JSON.stringify(await created.json()).includes("verifier"), false);
  const nurseLogin = await request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: nurseEmail, password: nursePassword }),
  });
  assert.equal(nurseLogin.status, 204);
  let nurseCookie = nurseLogin.headers.get("set-cookie").split(";")[0];
  // Conta criada pela gestão: a senha é temporária. Até criar a própria, a sessão só troca a senha, lê o perfil e sai.
  const changePassword = (body, cookie = nurseCookie, source = origin) => request("/api/local/auth/password", {
    method: "POST", headers: { cookie, origin: source, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const blocked = await request("/api/local/directory", { headers: { cookie: nurseCookie } });
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, "PASSWORD_CHANGE_REQUIRED");
  assert.equal((await (await request("/api/local/profile", { headers: { cookie: nurseCookie } })).json()).passwordChangeRequired, true);
  const ownPassword = randomBytes(24).toString("hex");
  assert.equal((await changePassword({ newPassword: ownPassword, confirmPassword: ownPassword }, nurseCookie, "https://example.test")).status, 403);
  assert.equal((await changePassword({ newPassword: ownPassword, confirmPassword: ownPassword + "x" })).status, 400);
  assert.equal((await changePassword({ newPassword: nursePassword, confirmPassword: nursePassword })).status, 400);
  assert.equal((await changePassword({ newPassword: "curta", confirmPassword: "curta" })).status, 400);
  const changed = await changePassword({ newPassword: ownPassword, confirmPassword: ownPassword });
  assert.equal(changed.status, 200);
  assert.equal(typeof (await changed.json()).landing, "string");
  assert.equal((await request("/api/local/directory", { headers: { cookie: nurseCookie } })).status, 200);
  assert.equal((await changePassword({ newPassword: ownPassword + "y", confirmPassword: ownPassword + "y" })).status, 412);
  const loginNurse = pass => request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: nurseEmail, password: pass }),
  });
  assert.equal((await loginNurse(nursePassword)).status, 401);
  nursePassword = ownPassword;
  // Sem loop: sair e entrar de novo com a senha própria vai direto ao painel, sem nova troca.
  const nurseAgain = await loginNurse(nursePassword);
  assert.equal(nurseAgain.status, 204);
  nurseCookie = nurseAgain.headers.get("set-cookie").split(";")[0];
  assert.equal((await (await request("/api/local/profile", { headers: { cookie: nurseCookie } })).json()).passwordChangeRequired, undefined);
  console.log("PASS senha temporária: troca obrigatória, API bloqueada até a troca, senha temporária recusada depois e sem loop no novo login");
  const nurseRequest = path => request("/api/local/" + path, { headers: { cookie: nurseCookie } });
  const deda = (path, method = "GET", body, cookie = headers.cookie, source = origin) => request(`/api/local/deda${path}`, {
    method, headers: { cookie, ...(method !== "GET" ? { origin: source, "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal((await deda("/status", "GET", undefined, "")).status, 401);
  assert.equal((await deda("/turns", "POST", { message: "Como uso esta tela?", path: "/equipes" }, headers.cookie, "http://example.test")).status, 403);
  const turn = await deda("/turns", "POST", { message: "Como uso esta tela?", path: "/equipes" });
  assert.equal(turn.status, 200);
  const answer = await turn.json();
  assert.match(answer.message.content, /Equipes/);
  assert.doesNotMatch(answer.message.content, /docker|postgres|\/srv\//i);
  // Atrás do proxy HTTPS, envios da Deda (correção para a gestão, suporte, conversa) passam pela mesma checagem de origem.
  // node:http em vez de fetch: o cabeçalho Host precisa ser o do domínio do proxy.
  const viaProxy = (path, body, source = `https://${proxyHost}`) => new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const call = httpRequest(`${origin}/api/local/deda${path}`, { method: "POST", headers: { cookie: nurseCookie, host: proxyHost,
      "x-forwarded-proto": "https", origin: source, "content-type": "application/json", "content-length": Buffer.byteLength(payload) } }, response => {
      response.resume();
      response.on("end", () => resolve({ status: response.statusCode }));
    });
    call.on("error", reject);
    call.end(payload);
  });
  const proxiedCorrection = await viaProxy("/support", { path: "/equipes", kind: "change", note: "",
    items: [{ component: { tag: "button", selector: "body > div > main > section:nth-of-type(2) > button" }, note: "Destacar o botão.", edit: { "background-color": "#00d000" } }] });
  assert.equal(proxiedCorrection.status, 201);
  assert.equal((await viaProxy("/support", { path: "/equipes", kind: "question", note: "Origem forjada por outro site." }, "https://example.test")).status, 403);
  assert.equal((await viaProxy("/turns", { message: "Como uso esta tela?", path: "/equipes" })).status, 200);
  // Respostas com dados do PEC e links montados pelo servidor, no escopo de quem pergunta.
  const childReport = await deda("/turns", "POST", { message: "Como gero um relatório sobre número de atendimento infantil?", path: "/relatorios/producao", search: "?cnes=9900001&competencia=2025-10" });
  assert.equal(childReport.status, 200);
  const childReply = (await childReport.json()).message;
  assert.equal(childReply.meta.source, "pec");
  assert.match(childReply.links[0].href, /^\/relatorios\/producao\?/);
  const childLink = new URLSearchParams(childReply.links[0].href.split("?")[1]);
  assert.deepEqual([childLink.get("cnes"), childLink.get("competencia"), childLink.get("faixaEtaria"), childLink.get("groupBy")], ["9900001", "2025-10", "crianca", "cbo"]);
  const visitTurn = await deda("/turns", "POST", { message: "Qual foi a última visita realizada pelos ACS?", path: "/acs", search: "?cnes=9900002&competencia=2025-10" }, nurseCookie);
  assert.equal(visitTurn.status, 200);
  const visitReply = (await visitTurn.json()).message;
  assert.equal(visitReply.meta.source, "pec");
  assert.match(visitReply.content, /Última visita de cada ACS|Não há visitas de ACS/);
  // A unidade pedida pela tela fora do vínculo é trocada pela unidade autorizada da pessoa.
  assert(visitReply.links.every(link => link.href.includes("cnes=9900001")));
  assert.equal((await deda("/turns", "POST", { message: "oi", path: "/", search: "x".repeat(301) })).status, 400);
  assert.equal((await deda(`/conversations/${answer.conversationId}`, "GET", undefined, nurseCookie)).status, 404);
  const reportDenied = await deda("/reports", "POST", { kind: "producao", cnes: "9900002", month: "2025-10", cadence: "daily" }, nurseCookie);
  assert.equal(reportDenied.status, 403);
  const reportCreated = await deda("/reports", "POST", { kind: "producao", cnes: "9900001", month: "2025-10", cadence: "daily" }, nurseCookie);
  assert.equal(reportCreated.status, 201);
  const reportJob = await reportCreated.json();
  const reportState = await until("Deda preparou o relatório sintético", async () => {
    const response = await deda("/automations", "GET", undefined, nurseCookie);
    const state = await response.json();
    return state.jobs.find(job => job.id === reportJob.id && job.lastRun);
  });
  assert.equal(reportState.status, "Relatório pronto para baixar");
  assert.match(reportState.ref, /^[0-9a-f]{32}$/);
  // Estado operacional na conversa: sem abrir nem resumir o conteúdo do arquivo.
  const stateTurn = await deda("/turns", "POST", { message: "Meus relatórios estão prontos?", path: "/relatorios" }, nurseCookie);
  assert.equal(stateTurn.status, 200);
  const stateReply = (await stateTurn.json()).message;
  assert.equal(stateReply.meta.source, "pec");
  assert.match(stateReply.content, /relatórios recorrentes/);
  assert.doesNotMatch(stateReply.content, /,CNS|\bCNS\b/);
  // Anexo não é lido: a resposta é determinística e o conteúdo não entra na conversa.
  const attachTurn = await deda("/turns", "POST", { message: "Resuma este arquivo.\n\n[Anexo: sintetico.csv]\nCANARIO-QA-ANEXO,123", path: "/relatorios" }, nurseCookie);
  assert.equal(attachTurn.status, 200);
  const attachReply = await attachTurn.json();
  assert.match(attachReply.message.content, /Não leio o conteúdo de anexos/);
  const attachSaved = await (await deda(`/conversations/${attachReply.conversationId}`, "GET", undefined, nurseCookie)).text();
  assert.doesNotMatch(attachSaved, /CANARIO-QA-ANEXO/);
  // Download em canal separado: confirmação humana, ticket de uso único e referência opaca.
  const confirm = await deda(`/reports/${reportJob.id}/download`, "POST", undefined, nurseCookie);
  assert.equal(confirm.status, 200);
  const { ticket } = await confirm.json();
  assert.match(ticket, /^[0-9a-f]{48}$/);
  const download = await deda(`/downloads/${reportState.ref}?ticket=${ticket}`, "GET", undefined, nurseCookie);
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-type") ?? "", /text\/csv/);
  assert.equal((await deda(`/downloads/${reportState.ref}?ticket=${ticket}`, "GET", undefined, nurseCookie)).status, 404);
  assert.equal((await deda(`/downloads/${reportState.ref}?ticket=qualquer`)).status, 404);
  const activity = await deda("/activities", "POST", { title: "Revisar indicadores da unidade", dueAt: "2025-11-01T12:00:00.000Z", cadence: "once" }, nurseCookie);
  assert.equal(activity.status, 201);
  const activityId = (await activity.json()).id;
  assert.equal((await deda(`/activities/${activityId}/done`, "POST", {}, nurseCookie)).status, 200);
  const support = await deda("/support", "POST", { path: "/equipes", kind: "question", note: "Como comparar duas equipes?" }, nurseCookie);
  assert.equal(support.status, 201);
  const supportItem = await support.json();
  const component = { tag: "button", selector: "body > div > main > section:nth-of-type(2) > button" };
  const change = items => deda("/support", "POST", { path: "/equipes", kind: "change", note: "", items }, nurseCookie);
  assert.equal((await change([{ component: { tag: "button", selector: 'button[aria-label="Registro sintético"]' }, note: "Destacar.",
    edit: { "background-color": "#00d000" } }])).status, 400);
  assert.equal((await change([{ component, note: "", edit: { "background-color": "url(https://example.test)" } }])).status, 400);
  assert.equal((await change([{ component, note: "", edit: { padding: "12px; position: fixed" } }])).status, 400);
  assert.equal((await change([{ component, note: "" }])).status, 400);
  assert.equal((await change(Array.from({ length: 21 }, () => ({ component, note: "Destacar." })))).status, 400);
  assert.equal((await deda("/support", "POST", { path: "/equipes", kind: "question", note: "",
    items: [{ component, note: "Destacar.", edit: { "font-size": "20px" } }] }, nurseCookie)).status, 400);
  const bugReport = await deda("/support", "POST", { path: "/equipes", kind: "bug", note: "", items: [{ component, note: "O botão não responde." }] }, nurseCookie);
  assert.equal(bugReport.status, 201);
  assert.deepEqual((await bugReport.json()).items, [{ component, note: "O botão não responde." }]);
  const context = await (await deda("/context?path=/relatorios/producao", "GET", undefined, nurseCookie)).json();
  assert.equal(context.title, "Relatórios");
  assert.match(context.context, /^Tela Relatórios da plataforma\./);
  assert.equal(context.quickActions.length, 3);
  const noteTurn = await deda("/turns", "POST", { message: "Anota que preciso revisar a lista nominal", path: "/vinculo-acompanhamento/cadastro-individual" }, nurseCookie);
  assert.equal(noteTurn.status, 200);
  const noteReply = await noteTurn.json();
  assert.match(noteReply.message.content, /^Anotei: “preciso revisar a lista nominal”/);
  assert.equal(noteReply.message.meta.screen, "Cadastro individual");
  const notes = (await (await deda("/notes", "GET", undefined, nurseCookie)).json()).items;
  assert.equal(notes.length, 1);
  assert.equal((await (await deda("/notes")).json()).items.length, 0);
  assert.equal((await deda(`/notes/${notes[0].id}`, "DELETE")).status, 404);
  assert.equal((await deda(`/notes/${notes[0].id}`, "DELETE", undefined, nurseCookie)).status, 204);
  assert.equal((await deda("/support", "POST", { path: "/equipes", kind: "change", note: "Deixar este botão em destaque.",
    component, edit: { background: "#00d000" } }, nurseCookie)).status, 400);
  const items = [{ component, note: "Deixar em destaque.", edit: { "background-color": "#00d000", "font-weight": "700", "border-radius": "8px" } },
    { component: { tag: "h2", selector: "body > div > main > h2" }, note: "Aumentar o título.", edit: { "font-size": "28px" } }];
  const visual = await deda("/support", "POST", { path: "/equipes", kind: "change", note: "Revisar o destaque da tela.", items }, nurseCookie);
  assert.equal(visual.status, 201);
  const visualItem = await visual.json();
  assert.deepEqual(visualItem.items, items);
  assert.equal((await (await deda("/support")).json()).items.some(item => item.id === visualItem.id), false);
  assert.equal((await (await deda("/support", "GET", undefined, nurseCookie)).json()).items.some(item => item.id === visualItem.id), true);
  assert.equal((await (await deda("/support")).json()).items.some(item => item.id === supportItem.id), false);
  assert.equal((await deda("/support/queue", "GET", undefined, nurseCookie)).status, 403);
  assert.equal((await (await deda("/support/queue")).json()).items.some(item => item.id === supportItem.id), true);
  assert.equal((await deda(`/support/${supportItem.id}/decision`, "POST", { status: "resolved", answer: "Abra Equipes e escolha a competência.", version: 99 })).status, 409);
  assert.equal((await deda(`/support/${supportItem.id}/decision`, "POST", { status: "resolved", answer: "Consulte o backend em /srv/projects.", version: 1 })).status, 400);
  assert.equal((await deda(`/support/${supportItem.id}/decision`, "POST", { status: "resolved", answer: "Abra Equipes e escolha a competência.", version: 1 })).status, 200);
  console.log("PASS Deda: sessão, orientação, seleção estrutural, edição por componente, isolamento, relatório recorrente, atividade e triagem");
  const territorialScope = { cnes: "9900001", ine: "9900000001", month: "2025-10" };
  const workspace = (path, input, cookie = headers.cookie, source = origin) => request(`/api/local/workspaces/${path}`, {
    method: "POST", headers: { cookie, origin: source, "content-type": "application/json" }, body: JSON.stringify(input),
  });
  assert.equal((await workspace("visits", territorialScope, "")).status, 401);
  assert.equal((await workspace("visits", territorialScope, headers.cookie, "http://example.test")).status, 403);
  assert.equal((await workspace("visits", { ...territorialScope, cnes: "9900002" }, nurseCookie)).status, 403);
  assert.equal((await workspace("visits", { ...territorialScope, ine: "9900000004" }, nurseCookie)).status, 403);
  assert.equal((await workspace("visits/xlsx", territorialScope, nurseCookie)).status, 403);
  assert.equal((await workspace("follow-up", territorialScope, nurseCookie)).status, 403);
  assert.equal((await workspace("visits/detail", { ...territorialScope, citizen: "53" })).status, 404);
  const visitsResponse = await workspace("visits", territorialScope);
  assert.equal(visitsResponse.status, 200, "consolidação de cidadãos");
  assert.equal(visitsResponse.headers.get("cache-control"), "no-store");
  const cohortVisits = await visitsResponse.json();
  assert.equal(cohortVisits.total, 51);
  assert.equal(cohortVisits.totals.events, 11);
  assert.equal(cohortVisits.totals.completedEvents, 8);
  assert.equal(cohortVisits.totals.absent, 2);
  assert.equal(cohortVisits.totals.refused, 1);
  assert.equal(cohortVisits.totals.noEvents, 44);
  assert.equal(cohortVisits.cells.reduce((sum, cell) => sum + cell.count, 0), 6);
  const sameDay = await (await workspace("visits", { ...territorialScope, month:"2025-09",day:"2025-09-01", search:"Registro sintético 01" })).json();
  assert.equal(sameDay.rows[0].events, 4);
  assert.equal(sameDay.rows[0].completed, 2);
  assert.equal(sameDay.rows[0].outcome, "1");
  const absentCitizen = await (await workspace("visits", { ...territorialScope, outcome:"3", area:"02" })).json();
  assert.equal(absentCitizen.total, 1);
  assert.equal(absentCitizen.rows[0].last, null);
  assert.equal(absentCitizen.rows[0].attempt, "2025-10-31");
  assert.equal((await (await workspace("visits", { ...territorialScope, search:"Registro sintético 21" })).json()).total, 2);
  assert.equal((await (await workspace("visits", { ...territorialScope, page:2 })).json()).rows.length, 21);
  const followResponse = await workspace("follow-up", territorialScope);
  assert.equal(followResponse.status, 200, "acompanhamento gerencial");
  const follow = await followResponse.json();
  assert.equal(follow.rows.find(row => row.citizen === "11").contacts, 2);
  assert.equal(follow.rows.find(row => row.citizen === "11").practices, 0);
  assert.equal(follow.rows.find(row => row.citizen === "11").tracked, false);
  assert.equal(follow.rows.find(row => row.citizen === "1").tracked, true);
  const benefit = await (await workspace("follow-up", { ...territorialScope, group:"benefit" })).json();
  assert.equal(benefit.total, 1);
  const followDetail = await (await workspace("follow-up/detail", { ...territorialScope, citizen:"1" })).json();
  assert.equal(followDetail.registration.ci, "2025-07-01");
  assert.equal(followDetail.registration.cdt, "2025-07-01");
  assert(followDetail.history.some(group => group.category === "medicine" && group.eligible >= 2));
  const masked = await (await workspace("visits/detail", { ...territorialScope, citizen:"1" }, nurseCookie)).json();
  assert.equal(masked.cns, null);
  assert.equal(masked.history, null);
  const workbookResponse = await workspace("visits/xlsx", { ...territorialScope, search:"Registro sintético 11" });
  assert.equal(workbookResponse.status, 200);
  const { read } = await import("xlsx");
  const sheet = read(Buffer.from(await workbookResponse.arrayBuffer())).Sheets.Resultado;
  assert.equal(sheet.D2.v, "=1+1");
  assert.equal(sheet.D2.t, "s");
  assert.equal(sheet.D2.f, undefined);
  const print = await workspace("visits/pdf", { ...territorialScope, search:"Registro sintético 11" });
  assert.equal(print.status, 200);
  assert.equal(Buffer.from(await print.arrayBuffer()).toString("ascii",0,4), "%PDF");
  const familyResponse = await workspace("families", territorialScope);
  assert.equal(familyResponse.status, 200, "famílias visitadas");
  const families = await familyResponse.json();
  assert.equal(families.total, 1);
  assert.equal(families.rows[0].last, "2025-10-31");
  const followScore = await (await workspace("follow-up/score", territorialScope)).json();
  assert.equal(followScore.history.length, 6);
  assert.equal(followScore.history.at(-1).parameter, null);
  assert.match(followScore.history.at(-1).reason, /PBF\/BPC/);
  const cancelDb = new pg.Client({ host:"fixture-pec", database:"esus", user:"postgres", password:process.env.SUS_FIXTURE_PEC_PASSWORD });
  await cancelDb.connect();
  const disconnect = new AbortController();
  try {
    await cancelDb.query("BEGIN");
    await cancelDb.query("LOCK TABLE tb_fat_visita_domiciliar IN ACCESS EXCLUSIVE MODE");
    const disconnected = request("/api/local/workspaces/visits", { method:"POST", signal:disconnect.signal,
      headers:{ cookie:headers.cookie,origin,"content-type":"application/json" }, body:JSON.stringify(territorialScope) });
    const poll = async () => {
      await cancelDb.query("SELECT pg_stat_clear_snapshot()");
      return cancelDb.query(`SELECT count(*)::int AS pending FROM pg_stat_activity
        WHERE application_name='sus-analytics-web' AND state='active' AND wait_event_type='Lock'`);
    };
    await until("A consulta sintética aguardou o lock de teste",async () => (await poll()).rows[0].pending>0);
    disconnect.abort();
    await assert.rejects(disconnected,{name:"AbortError"});
    await cancelDb.query("ROLLBACK");
    await until("O pool voltou a responder após cancelamento", async () => (await workspace("visits",territorialScope)).ok);
  } finally {
    disconnect.abort();
    await cancelDb.end();
  }
  console.log("PASS cidadãos, tentativas no mesmo dia, consolidação nativa, contatos, permissões, PDF e XLSX sem fórmula");
  const feedbackScope={cnes:"9900001",ine:"9900000001",start:"2025-10-01",end:"2025-10-31"};
  const feedback = (view, params={}, cookie=headers.cookie, source=origin) => request("/api/local/feedback/"+view,{
    method:"POST",headers:{cookie,origin:source,"content-type":"application/json"},body:JSON.stringify({...feedbackScope,...params}),
  });
  async function feedbackData(view,params) {
    const response=await feedback(view,params);
    assert.equal(response.status,200,view);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return response.json();
  }
  assert.equal((await feedback("agenda",{},"")).status,401);
  assert.equal((await feedback("agenda",{},headers.cookie,"http://example.test")).status,403);
  assert.equal((await feedback("agenda",{},nurseCookie)).status,403);
  assert.equal((await feedback("lotacoes",{},nurseCookie)).status,403);
  assert.equal((await feedback("microareas-distritos",{},nurseCookie)).status,403);
  assert.equal((await feedback("dose-imunizante",{},nurseCookie)).status,403);
  assert.equal((await feedback("pse",{cnes:"9900002",ine:"9900000002"},nurseCookie)).status,403);
  assert.equal((await feedback("agenda",{start:"2025-01-01"})).status,400);
  assert.equal((await feedback("agenda",{unexpected:"1"})).status,400);
  const turns = await feedbackData("atendimentos");
  assert(turns.totalEvents>0,"Produção por turno");
  assert(turns.rows.every(r=>r.manha+r.tarde+r.noite+r.semturno===r.total));
  const agenda = await feedbackData("agenda");
  assert.equal(agenda.total,2);
  assert.equal(agenda.rows.find(row=>row.data.endsWith("09:45")).profissional,"Dentista sintético");
  assert.equal((await feedbackData("agenda",{worker:"ausente sintético"})).total,0);
  const attendance = await feedbackData("atendimentos-pessoa");
  assert.equal(attendance.total,1);
  assert.equal(attendance.rows[0].total,1);
  assert.equal(attendance.rows[0].data,"2025-10-20 09:00");
  const others = await feedbackData("atendimentos-pessoa",{attendance:attendance.rows[0].id});
  assert.equal(others.total,1);
  assert.deepEqual(others.rows.map(({data,cnes})=>[data,cnes]),[["2025-10-12 10:30","9900001"]]);
  assert.equal((await feedbackData("atendimentos-pessoa",{attendance:"4"})).total,0);
  assert.equal((await feedback("atendimentos-pessoa",{attendance:attendance.rows[0].id},nurseCookie)).status,403);
  assert.equal((await feedbackData("condicoes",{condition:"diabetes"})).rows[0].condicao,"Gestação, Diabetes");
  assert.equal((await feedbackData("cadastro-individual",{search:"Registro sintético 01"})).rows[0].cdt,"2025-07-01");
  const services = await feedbackData("estabelecimentos",{service:"vacinação"});
  assert.equal(services.rows[0].tipo,"Equipe de Saúde da Família");
  assert.match(services.rows[0].detail,/Vacinação sintética/);
  assert.equal((await feedbackData("estabelecimentos",{service:"outra unidade"})).total,0);
  const areas = (await feedbackData("microareas-distritos",{area:"01"})).rows;
  assert.equal(areas[0].area,"01");
  assert(areas[0].pessoas>0);
  const doses = await feedbackData("dose-imunizante",{vaccine:"Influenza"});
  assert.equal(doses.total,2);
  assert(doses.rows.some(row=>row.detail.includes("Registro anterior")));
  const influenza = await feedbackData("campanha-gripe");
  assert.deepEqual(influenza.rows.filter(row=>row.data).map(row=>row.data),["2025-10-15"]);
  assert.equal((await feedbackData("campanha-gripe",{worker:"sem profissional correspondente"})).total,0);
  for (const view of ["pbf-criancas-mulheres","pbf-gestantes"]) {
    const benefits = await feedbackData(view,{area:"01"});
    assert.deepEqual(benefits.benefit,{term:"202502",available:true});
    assert.equal(benefits.total,1);
    assert.deepEqual(benefits.rows.map(r=>[r.acompanhado,r.peso,r.altura]),[["Sem retorno oficial",68.2,165]]);
    const absent = await feedbackData(view,{start:"2025-06-01",end:"2025-06-30"});
    assert.deepEqual(absent.benefit,{term:"202501",available:false});
    assert.equal(absent.total,0);
    assert.equal((await feedback(view,{},nurseCookie)).status,403);
  }
  assert.equal((await feedbackData("lotacoes",{search:"Dentista"})).rows[0].nome,"Dentista sintético");
  assert.equal((await feedbackData("escolas")).total,1);
  const pse = (await feedbackData("pse")).rows[0];
  assert.deepEqual([pse.a03,pse.a09,pse.a12,pse.a13,pse.a14],[1,0,1,1,0]);
  assert((await feedbackData("envio-app")).total>0);
  assert.equal((await feedbackData("procedimentos")).rows[0].nome,"Procedimento sintético");
  const tria = (await feedbackData("tria")).rows.find(row=>row.nome==="Registro sintético 01");
  assert.deepEqual([tria.tria,tria.avaliados,tria.necessidade],["Risco identificado",1,1]);
  assert.equal((await feedbackData("aedes")).total,1);
  assert.equal((await feedbackData("cardiovascular")).rows[0].risco,"Risco cardiovascular moderado");
  const cadastro = await feedbackData("cadastro-individual",{minAge:18});
  assert.equal(cadastro.registration.locatedHomes,1);
  assert.equal(cadastro.registration.cells.length,0);
  assert.equal(cadastro.rows.some(row=>Object.hasOwn(row,"lat") || Object.hasOwn(row,"residence")),false);
  assert((await json("feedback-admin/audit")).some(row=>row.resource==="/local/feedback/agenda"));
  assert((await json("feedback-admin/permissions")).some(row=>row.resources.includes("Visualizar prontuário")));
  assert.equal((await json("feedback-admin/sync"))[0].sessions,1);
  assert.equal((await nurseRequest("feedback-admin/sync")).status,403);
  console.log("PASS consultas Feedback, privacidade do mapa, escopo, histórico, serviços, imunização, Bolsa Família e administração");
  const nurseDirectory = await (await nurseRequest("acs/directory")).json();
  assert.equal(nurseDirectory.userCnes, "9900001");
  assert.equal(nurseDirectory.teams.every(team => team.cnes === "9900001"), true);
  assert.equal((await nurseRequest("acs/timeline?cnes=9900002&month=2025-10")).status, 403);
  assert.equal((await nurseRequest("acs/timeline?ine=9900000002&month=2025-10")).status, 403);
  assert.equal((await nurseRequest("users")).status, 403);
  assert.equal((await nurseRequest("settings")).status, 403);
  assert.equal((await request("/api/local/users", {
    method: "POST", headers: { cookie: nurseCookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ name: "Intruso", cnes: "9900002" }),
  })).status, 403);
  assert.equal((await nurseRequest("rbac")).status, 403);
  assert.equal((await request("/api/local/acs/goals", {
    method: "POST", headers: { cookie: nurseCookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ cnes: "9900001", ine: "9900000001", month: "2025-10", title: "Meta indevida", metric: "completed", target: 10 }),
  })).status, 403);
  const createdGoalRes = await request("/api/local/acs/goals", {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ cnes: "9900001", ine: "9900000001", month: "2025-10", title: "Meta visitas realizadas QA", metric: "completed", target: 10 }),
  });
  assert.equal(createdGoalRes.status, 201);
  const createdGoal = await createdGoalRes.json();
  const goalsPayload = await json("acs/goals", `${primary}&month=2025-10`);
  assert.equal(goalsPayload.goals.length, 1);
  assert.equal(goalsPayload.goals[0].currentValue, 6);
  assert.equal(goalsPayload.goals[0].progressPercent, 60);
  assert.equal((await request(`/api/local/acs/goals/${createdGoal.id}`, {
    method: "DELETE", headers: { ...headers, origin },
  })).status, 204);
  assert.equal((await request("/api/local/rbac/enfermeiro", {
    method: "PUT", headers: { cookie: nurseCookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ permissions: [] }),
  })).status, 403);
  assert.equal((await nurseRequest("acs/timeline?month=2025-10")).status, 200);
  const rbacPolicy = await json("rbac");
  assert.equal(rbacPolicy.profiles.length, 16);
  // A Gestão ACS é liberada pela permissão da tela (page:eventos-visita), a mesma que o cartão e o menu usam.
  const restrictedPerms = rbacPolicy.matrix.enfermeiro.filter(key => key !== "page:eventos-visita");
  assert.equal((await request("/api/local/rbac/enfermeiro", {
    method: "PUT", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ permissions: restrictedPerms }),
  })).status, 200);
  assert.equal((await nurseRequest("acs/timeline?month=2025-10")).status, 403);
  assert.equal((await request("/api/local/rbac/enfermeiro/reset", {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({}),
  })).status, 200);
  assert.equal((await nurseRequest("acs/timeline?month=2025-10")).status, 200);
  const nurseRecord = (await json("users")).find(item => item.email === nurseEmail);
  assert(nurseRecord && nurseRecord.rbacProfileId === "enfermeiro");
  assert.equal((await request(`/api/local/users/${nurseRecord.id}`, {
    method: "PATCH", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ status: "inactive" }),
  })).status, 200);
  assert.equal((await nurseRequest("directory")).status, 401);
  // Conta inativada pela gestão: com a senha certa, a pessoa sabe que o acesso está inativo (sem criar sessão).
  assert.equal((await request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: nurseEmail, password: nursePassword }),
  })).status, 403);
  assert.equal((await request(`/api/local/users/${nurseRecord.id}`, {
    method: "PATCH", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ status: "active", notifyWhatsApp: true }),
  })).status, 200);
  const nurseRelogin = await request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: nurseEmail, password: nursePassword }),
  });
  assert.equal(nurseRelogin.status, 204);
  nurseCookie = nurseRelogin.headers.get("set-cookie").split(";")[0];
  console.log("PASS conta de enfermagem, RBAC dinâmico, inativação imediata e diretório restrito pela API");
  const dentalEmail = "dentista@example.test";
  const dentalPassword = randomBytes(24).toString("hex");
  const register = (cpf, extra = {}) => request("/api/local/auth/register", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ cpf, email: dentalEmail, password: dentalPassword, ...extra }),
  });
  assert.equal((await register("00000000000")).status, 400);
  assert.equal((await register("52998224725", { role: "admin" })).status, 400);
  const absent = await register("39053344705");
  assert.equal(absent.status, 202);
  const publicMessage = await absent.json();
  for (const cpf of ["11144477735", "12345678909", "529.982.247-25", "52998224725"]) {
    const result = await register(cpf);
    assert.equal(result.status, 202);
    assert.deepEqual(await result.json(), publicMessage);
  }
  const dentalLogin = () => request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: dentalEmail, password: dentalPassword }),
  });
  // Conta pendente responde como senha inválida: um aviso de pendência revelaria se o CPF cadastrado tem vínculo no PEC.
  const pendingLogin = await dentalLogin();
  assert.equal(pendingLogin.status, 401);
  assert.equal((await pendingLogin.json()).message, "E-mail ou senha inválidos.");
  const wrongPassword = await request("/api/local/auth/login", { method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: dentalEmail, password: "senha-errada-123456" }) }); // gitleaks:allow senha de teste errada (falso positivo)
  assert.equal(wrongPassword.status, 401);
  assert.match((await (await register("123")).json()).message, /CPF/);
  const registrationAudit = readFileSync("/run/acs-state/registration-audit.ndjson", "utf8");
  for (const outcome of ["no-link", "pending", "duplicate"]) assert(registrationAudit.includes(`"outcome":"${outcome}"`), outcome);
  assert(!registrationAudit.includes("52998224725") && !registrationAudit.includes(dentalEmail));
  const pendingBefore = (await json("users/pending-count")).pending;
  assert(pendingBefore >= 1);
  const registered = (await json("users")).find(user => user.email === dentalEmail);
  assert(registered && registered.status === "pending" && registered.source === "PEC");
  assert.equal(registered.rbacProfileStored, "odontologo");
  assert.equal(registered.rbacProfileProposed, "odontologo");
  assert.equal(registered.profession, "Cirurgião-dentista");
  assert.equal(registered.pecIdentity.assignments[0].cnes, "9900001");
  assert.equal(JSON.stringify(registered).includes("verifier"), false);
  assert.equal(readFileSync("/run/acs-state/users.json","utf8").includes("52998224725"), false);
  const approve = confirmation => request("/api/local/users/" + registered.id + "/approve", {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ identityConfirmed: confirmation }),
  });
  assert.equal((await approve(false)).status, 403);
  const invalidProfile = await request("/api/local/users/" + registered.id + "/approve", {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ identityConfirmed: true, rbacProfileId: "perfil-inexistente" }),
  });
  assert.equal(invalidProfile.status, 400);
  assert.equal((await approve(true)).status, 200);
  assert.equal((await approve(true)).status, 412);
  assert.equal((await json("users/pending-count")).pending, pendingBefore - 1);
  const dentalSession = await dentalLogin();
  assert.equal(dentalSession.status, 204);
  const dentalCookie = dentalSession.headers.get("set-cookie").split(";")[0];
  const dentalRequest = path => request("/api/local/" + path, { headers: { cookie: dentalCookie } });
  const dentalLanding = await request("/login", { headers: { cookie: dentalCookie } });
  assert.equal(dentalLanding.status, 302);
  assert.equal(dentalLanding.headers.get("location"), "/");
  assert.equal((await dentalRequest("directory")).status, 200);
  assert.equal((await (await dentalRequest("directory")).json()).teams.length, 5);
  const nominalDirectory = await (await dentalRequest("directory?view=nominal")).json();
  assert(nominalDirectory.teams.every(team => team.cnes === "9900001"));
  assert.equal((await dentalRequest("indicators?" + dental + "&month=2025-10&code=B2")).status, 200);
  assert.equal((await dentalRequest("roster?" + dental)).status, 403);
  assert.equal((await dentalRequest("contributions?" + dental + "&month=2025-10&code=B2")).status, 403);
  assert.equal((await dentalRequest("roster?" + primary)).status, 200);
  // Variações de caminho que o Express casaria ficam fora da API: nem RBAC, nem escopo, nem auditoria nominal são contornados.
  const auditLines = () => { try { return readFileSync("/run/acs-state/access-audit.ndjson", "utf8").split("\n").filter(Boolean).length; } catch { return 0; } };
  const auditBeforeVariants = auditLines();
  for (const variant of ["Roster?" + primary, "roster/?" + primary, "ROSTER?" + primary, "roster%2f?" + primary,
    "contributions/?" + primary + "&month=2025-10&code=C1", "ACS/timeline?" + primary, "Indicators?" + primary + "&month=2025-10"]) {
    for (const cookie of [headers.cookie, nurseCookie, dentalCookie]) {
      assert.equal((await request("/api/local/" + variant, { headers: { cookie } })).status, 404, variant);
    }
  }
  assert.equal(auditLines(), auditBeforeVariants);
  assert.equal((await dentalRequest("roster?" + primary)).status, 200);
  assert.equal(auditLines(), auditBeforeVariants + 1);
  // Aprovação pela enfermeira da unidade (CBO 2235*): só a própria unidade e o perfil proposto pelo PEC.
  const registerAs = (cpf, mail, pass) => request("/api/local/auth/register", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ cpf, email: mail, password: pass }),
  });
  const loginAs = (mail, pass) => request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: mail, password: pass }),
  });
  const adminPost = (path, body) => request("/api/local/" + path, {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const pecNurseEmail = "enfermeira.pec@example.test";
  const pecNursePassword = randomBytes(24).toString("hex");
  assert.equal((await registerAs("73165824991", pecNurseEmail, pecNursePassword)).status, 202);
  const pecNurse = (await json("users")).find(user => user.email === pecNurseEmail);
  assert.equal(pecNurse.rbacProfileStored, "enfermeiro");
  assert.equal((await adminPost(`users/${pecNurse.id}/approve`, { identityConfirmed: true })).status, 200);
  const pecNurseSession = await loginAs(pecNurseEmail, pecNursePassword);
  assert.equal(pecNurseSession.status, 204);
  const pecNurseCookie = pecNurseSession.headers.get("set-cookie").split(";")[0];
  const asPecNurse = (path, method = "GET", body) => request("/api/local/" + path, {
    method, headers: { cookie: pecNurseCookie, ...(method !== "GET" ? { origin, "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  // Senha escolhida pelo próprio profissional no cadastro não é temporária.
  assert.equal((await (await asPecNurse("profile")).json()).passwordChangeRequired, undefined);
  const sameUnitEmail = "dentista.a@example.test";
  const otherUnitEmail = "dentista.b@example.test";
  assert.equal((await registerAs("48209137514", sameUnitEmail, dentalPassword)).status, 202);
  assert.equal((await registerAs("61520493851", otherUnitEmail, dentalPassword)).status, 202);
  // Lotado na unidade da enfermeira e em outra: a conta ativada leria as duas, então a decisão é da administração.
  const bothUnitsEmail = "dentista.ab@example.test";
  assert.equal((await registerAs("53802714644", bothUnitsEmail, dentalPassword)).status, 202);
  const nurseQueue = await (await asPecNurse("users/pending")).json();
  assert(nurseQueue.some(item => item.email === sameUnitEmail));
  assert(!nurseQueue.some(item => item.email === otherUnitEmail));
  assert(!nurseQueue.some(item => item.email === bothUnitsEmail));
  assert(nurseQueue.every(item => item.units.includes("9900001") && item.canChooseProfile === false));
  assert.equal(JSON.stringify(nurseQueue).includes("verifier"), false);
  assert.deepEqual(await (await asPecNurse("users/pending-count")).json(), { pending: nurseQueue.length, canApprove: true });
  assert.equal((await asPecNurse("users")).status, 403);
  const everyone = await json("users");
  const sameUnit = everyone.find(user => user.email === sameUnitEmail);
  const otherUnit = everyone.find(user => user.email === otherUnitEmail);
  const bothUnits = everyone.find(user => user.email === bothUnitsEmail);
  assert.equal((await asPecNurse(`users/${bothUnits.id}/approve`, "POST", { identityConfirmed: true })).status, 403);
  assert.equal((await adminPost(`users/${bothUnits.id}/reject`, {})).status, 200);
  assert.equal((await asPecNurse(`users/${otherUnit.id}/approve`, "POST", { identityConfirmed: true })).status, 403);
  assert.equal((await asPecNurse(`users/${otherUnit.id}/reject`, "POST", {})).status, 403);
  assert.equal((await asPecNurse(`users/${sameUnit.id}/approve`, "POST", { identityConfirmed: true, rbacProfileId: "admin_esus_pec" })).status, 403);
  assert.equal((await asPecNurse(`users/${sameUnit.id}/approve`, "POST", { identityConfirmed: false })).status, 403);
  // Uma solicitação não sai da fila por edição de status (pendente → inativa → ativa pularia a aprovação).
  assert.equal((await request(`/api/local/users/${sameUnit.id}`, {
    method: "PATCH", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify({ status: "inactive" }),
  })).status, 412);
  assert.equal((await asPecNurse(`users/${sameUnit.id}/approve`, "POST", { identityConfirmed: true })).status, 200);
  assert.equal((await json("users")).find(user => user.id === sameUnit.id).rbacProfileId, "odontologo");
  assert.equal((await dentalRequest("users/pending")).status, 403);
  assert.deepEqual(await (await dentalRequest("users/pending-count")).json(), { pending: 0, canApprove: false });
  assert.equal((await adminPost(`users/${otherUnit.id}/reject`, {})).status, 200);
  assert.equal((await json("users")).some(user => user.id === otherUnit.id), false);
  const approvalAudit = readFileSync("/run/acs-state/access-audit.ndjson", "utf8");
  assert(approvalAudit.includes('"resource":"/local/users/approve","cnes":"9900002","result":"denied"'));
  assert(approvalAudit.includes('"resource":"/local/users/approve","cnes":"9900001","result":"allowed"'));
  // A gestão redefine a senha do profissional: vale como temporária e exige a troca no próximo acesso.
  const resetPassword = randomBytes(24).toString("hex");
  assert.equal((await request(`/api/local/users/${sameUnit.id}`, {
    method: "PATCH", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify({ password: resetPassword }),
  })).status, 200);
  assert.equal((await json("users")).find(user => user.id === sameUnit.id).mustChangePassword, true);
  assert.equal((await loginAs(sameUnitEmail, dentalPassword)).status, 401);
  const resetSession = await loginAs(sameUnitEmail, resetPassword);
  assert.equal(resetSession.status, 204);
  const resetCookie = resetSession.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("/api/local/directory", { headers: { cookie: resetCookie } })).status, 403);
  // Correção de e-mail exige uma senha temporária na mesma edição (a senha é ligada ao e-mail).
  assert.equal((await request(`/api/local/users/${sameUnit.id}`, {
    method: "PATCH", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify({ email: "dentista.corrigido@example.test" }),
  })).status, 400);
  // Superadmin nominal concedido pelo servidor: a conta passa a agir como o superadmin, mantendo a própria identidade.
  const grantSuperadmin = grant => {
    const stored = JSON.parse(readFileSync("/run/acs-state/users.json", "utf8"));
    const target = stored.find(user => user.id === pecNurse.id);
    if (grant) target.superadmin = true; else delete target.superadmin;
    writeFileSync("/run/acs-state/users.json", JSON.stringify(stored) + "\n", { mode: 0o600 });
  };
  assert.equal((await asPecNurse("users")).status, 403);
  grantSuperadmin(true);
  const superProfile = await (await asPecNurse("profile")).json();
  assert.equal(superProfile.role, "admin");
  assert.equal(superProfile.id, pecNurse.id);
  assert.equal((await asPecNurse("users")).status, 200);
  assert.equal((await json("users")).find(user => user.id === pecNurse.id).rbacProfileLabel, "Superadmin");
  grantSuperadmin(false);
  assert.equal((await asPecNurse("users")).status, 403);
  console.log("PASS aprovação por escopo: enfermeira (CBO 2235) só na própria unidade e com o perfil do PEC, administração em qualquer unidade, recusa auditada e senha redefinida como temporária");
  console.log("PASS autocadastro CPF sem exposição pública, conta pendente sem oráculo de CPF, trilha mascarada, perfil proposto, ativação única, indicadores gerais com nominal restrito e caminhos não canônicos recusados");

  const directory = await json("directory");
  assert.equal(directory.teams.map(team => team.ine).join(), teams);
  assert.equal(directory.month, "2025-10");
  assert.equal((await api("roster", "cnes=9900001&ine=9900000002")).status, 403);
  assert.equal((await api("roster", `${primary}&page=0`)).status, 400);
  const roster1 = await json("roster", `${primary}&page=1`);
  const roster2 = await json("roster", `${primary}&page=2`);
  assert.equal(roster1.rows.length, 50);
  assert.equal(roster1.rows[0].name, "Nome social sintético 02");
  assert.equal(roster1.hasNextPage, true);
  assert.deepEqual(roster2, { rows: [{ name: "Registro sintético 51" }], page: 2, hasNextPage: false });
  assert.deepEqual((await json("roster", dental)).rows, [{ name: "Registro sintético 53" }]);
  assert.deepEqual((await json("roster", multi)).rows, []);
  assert.equal((await request(`/api/local/acs/map?${primary}&month=2025-10`)).status, 401);
  const visitMap = await json("acs/map", `${primary}&month=2025-10`);
  assert.deepEqual(visitMap.cells, [{ latitude: -1001, longitude: -4001, count: 6 }]);
  assert.deepEqual((await json("acs/map", `${primary}&month=2025-10&area=02`)).cells, []);
  const visits = await json("acs/timeline", "month=2025-10");
  assert.equal(visits.rows.length, 7);
  assert.equal(visits.rows[0].shift, "Manhã");
  assert.equal((await json("acs/timeline", "month=2025-10&search=Registro%20sintético%2001")).rows.length, 1);
  assert.equal((await json("acs/timeline", "month=2025-10&cnes=9900002")).rows.length, 0);
  assert.equal((await json("acs/timeline", "month=2025-10&day=2025-10-01")).rows.length, 0);
  // Produção por faixa etária: só atendimentos individuais e odontológicos, pela idade na data do registro.
  const quantityOf = (data, id) => (data.sections.find(item => item.id === id)?.rows ?? []).reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
  const productionAll = await json("reports/producao", "cnes=9900001&month=2025-10");
  const productionKids = await json("reports/producao", "cnes=9900001&month=2025-10&faixaEtaria=crianca");
  assert.deepEqual(productionKids.sections.map(item => item.id), ["individual", "odontologico"]);
  assert(quantityOf(productionAll, "individual") > 0);
  assert.equal(quantityOf(productionKids, "individual"), quantityOf(productionAll, "individual"));
  assert.equal(quantityOf(await json("reports/producao", "cnes=9900001&month=2025-10&faixaEtaria=idoso"), "individual"), 0);
  assert(productionKids.notes.some(note => note.includes("Crianças (0 a 11 anos)")));
  assert.equal((await api("reports/producao", "cnes=9900001&month=2025-10&faixaEtaria=bebe")).status, 400);
  // Atualidade: só datas agregadas, para qualquer sessão; o processamento do PEC atrás das fichas acende o aviso.
  assert.equal((await request("/api/local/freshness")).status, 401);
  // Observabilidade: toda resposta da API informa a duração no servidor (Server-Timing).
  assert.match((await api("freshness")).headers.get("server-timing") ?? "", /^app;dur=\d+(\.\d)?$/);
  const freshness = await json("freshness");
  assert.match(freshness.factsThrough, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(freshness.processedAt, "2025-10-31T01:00");
  assert.equal(freshness.formsThrough, "2025-11-20T09:00");
  assert.equal(freshness.stale, true);
  assert.deepEqual(freshness.lastRun, { startedAt: "2025-11-21T00:02", completedAt: null, interruptedStage: "Carga dos cadastros" });
  assert.equal(freshness.lastCompletedAt, "2025-10-30T00:21");
  assert.equal((await dentalRequest("freshness")).status, 200);
  console.log("PASS SAW-01 autenticação e barreira da API / SAW-03 cadastro, paginação e escopo SQL");

  const result = (metric, month) => metric.history.find(item => item.referenceMonth === month);
  const c1Query = `${primary}&month=2025-10&code=C1`;
  const c1 = (await json("indicators", c1Query)).indicators[0];
  assert.deepEqual(c1.history.map(item => item.status), ["NO_DATA", "READY", "BLOCKED_BY_DATA_CONTRACT", "READY"]);
  const aug = result(c1, "2025-08");
  assert.deepEqual([aug.numerator, aug.denominator, aug.value], [1, 2, 50]);
  const sep = result(c1, "2025-09");
  assert.equal(Object.hasOwn(sep, "value"), false);
  const oct = result(c1, "2025-10");
  assert.deepEqual([oct.numerator, oct.denominator, oct.value], [0, 1, 0]);
  assert.equal((await json("indicators", c1Query)).cache.status, "HIT");
  const contributions = (await json("contributions", `${primary}&month=2025-08&code=C1`)).rows;
  assert.equal(contributions.reduce((count, row) => count + row.numerator, 0), aug.numerator);
  assert.equal(contributions.reduce((count, row) => count + row.denominator, 0), aug.denominator);
  const blockedList = await api("contributions", `${primary}&month=2025-09&code=C1`);
  assert.equal(blockedList.status, 412);
  assert.equal(Object.hasOwn(await blockedList.json(), "rows"), false);
  assert.equal((await api("contributions", `${primary}&month=${directory.currentMonth}&code=C1`)).status, 412);
  assert.equal((await api("contributions", `${dental}&month=2025-08&code=C1`)).status, 403);

  const primaryPanel = await json("indicators", `${primary}&month=2025-08`);
  const dentalPanel = await json("indicators", `${dental}&month=2025-10`);
  const multiPanel = await json("indicators", `${multi}&month=2025-10`);
  assert.deepEqual(primaryPanel.indicators.map(item => item.code), ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "CVAT1", "CVAT2", "CVAT3", "CVAT4", "CVAT5", "CVAT6"]);
  assert.deepEqual(dentalPanel.indicators.map(item => item.code), ["B1", "B2", "B3", "B4", "B5", "B6"]);
  assert.deepEqual(multiPanel.indicators.map(item => item.code), ["M1", "M2"]);
  const divergencePath = "indicadores/divergencias";
  const divergenceQuery = `${dental}&code=B2&month=2025-10&month=2025-05`;
  assert.equal((await request(`/api/local/${divergencePath}?${divergenceQuery}`)).status, 401);
  assert.equal((await nurseRequest(`${divergencePath}?${divergenceQuery}`)).status, 403);
  assert.equal((await api(divergencePath, `${primary}&code=B2&month=2025-10`)).status, 400);
  for (const invalid of ["code=C1&month=2025-10", "code=B2&month=2025-10&month=2025-10",
    "code=B2&month=2025-10&month=2026-01", "code=B2&month=2025-01&month=2025-02&month=2025-03&month=2025-04&month=2025-05"]) {
    assert.equal((await api(divergencePath, `${dental}&${invalid}`)).status, 400);
  }
  assert.deepEqual((await json("directory", "view=divergencias")).teams.map(team => team.ine), ["9900000002"]);
  const unpublished = await json(divergencePath, divergenceQuery);
  assert.equal(unpublished.sourceStatus, "MISSING_SOURCE");
  assert.deepEqual(unpublished.rows.map(row => [row.month, row.pec?.value, row.siaps, row.difference]), [
    ["2025-05", undefined, null, null], ["2025-10", 100, null, null],
  ]);
  const publication = { cnes: "9900002", ine: "9900000002", code: "B2", month: "2025-10", unit: "percent",
    value: 75, numerator: 3, denominator: 4, exportedAt: "2025-11-12" };
  const importQuality = (results, cookie = headers.cookie, source = origin) => request("/api/local/territorial/quality-results", {
    method: "POST", headers: { cookie, origin: source, "content-type": "application/json" },
    body: JSON.stringify({ schema: "sus-analytics-web.siaps-quality-results.v1", results }),
  });
  assert.equal((await importQuality([publication], headers.cookie, "https://other.example.test")).status, 403);
  assert.equal((await importQuality([publication], nurseCookie)).status, 403);
  assert.equal((await importQuality([publication, publication])).status, 400);
  assert.equal((await importQuality([{ ...publication, unit: "score" }])).status, 400);
  assert.equal((await importQuality([{ ...publication, extra: "campo não previsto" }])).status, 400);
  const qualityPath = "/run/b360/siaps-quality-results.json";
  writeFileSync(qualityPath, "{}");
  assert.equal((await json(divergencePath, divergenceQuery)).sourceStatus, "INVALID_SOURCE");
  assert.equal((await importQuality([publication])).status, 409);
  unlinkSync(qualityPath);
  assert.deepEqual(await (await importQuality([publication, { ...publication, code: "B5", value: 0, numerator: 0 },
    { ...publication, ine: "9900000003", month: "2025-05" }])).json(), { imported: 3, total: 3 });
  assert.deepEqual(await (await importQuality([{ ...publication, exportedAt: "2025-11-11", value: 100 }])).json(),
    { imported: 0, total: 3 });
  const reconciled = await json(divergencePath, divergenceQuery);
  assert.deepEqual(reconciled.rows.map(row => [row.month, row.siaps?.value, row.difference, row.status]), [
    ["2025-05", undefined, null, "PENDING"], ["2025-10", 75, 25, "DIVERGENT"],
  ]);
  const [matching] = (await json(divergencePath, `${dental}&code=B5&month=2025-10`)).rows;
  assert.deepEqual([matching.pec.value, matching.siaps.value, matching.difference, matching.status], [0, 0, 0, "MATCH"]);
  console.log("PASS API: divergências PEC e Siaps por competência, autorização, importação e valor zero");
  for (const code of ["CVAT5", "CVAT6"]) {
    const metric = primaryPanel.indicators.find(item => item.code === code);
    assert.equal(result(metric, "2025-08").status, "BLOCKED_BY_DATA_CONTRACT");
  }
  const source = { authority: "Fonte sintética", document: "CVAT-QA", coveredThrough: "2025-08-31" };
  const records = ["2025-05", "2025-06", "2025-07", "2025-08"].map(month => ({
    cnes: "9900001", ine: "9900000001", month,
    benefits: { coverage: "PBF_E_BPC", withoutPriority: 300, demographicOnly: 100, benefitOnly: 100, both: 100, source },
    consolidation: {
      referencePopulation: 1000, individualOnly: 200, individualAndHousehold: 500,
      attendanceCount: 200, evaluations: 20, tieGroups: [],
      registrySource: source, populationSource: source, satisfactionSource: source,
    },
  }));
  const complements = "/run/b360/complementos.json";
  const complementSchema = "sus-analytics-web.cvat-complements.v1";
  const importComplements = (body, requestHeaders = headers) => request("/api/local/territorial/complements", {
    method: "POST", headers: { ...requestHeaders, origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const cvatQuery = `${primary}&month=2025-08&code=CVAT5&code=CVAT6`;
  const evaluation = `territorial/avaliacoes?${primary}&month=2025-08`;
  assert.deepEqual(await json("territorial/avaliacoes", `${primary}&month=2025-08`), {status:"MISSING_PERIOD"});
  assert.equal((await request("/api/local/"+evaluation)).status,401);
  assert.equal((await nurseRequest(`territorial/avaliacoes?${dental}&month=2025-08`)).status,403);
  assert((await json("directory", "view=avaliacoes")).teams.some(team=>team.ine==="9900000001"));
  assert.equal(result((await json("indicators", cvatQuery)).indicators[0], "2025-08").status, "BLOCKED_BY_DATA_CONTRACT");
  assert.equal((await importComplements({ schema: complementSchema, records }, {})).status, 401);
  assert.equal((await importComplements({ schema: complementSchema, records })).status, 200);
  assert.deepEqual(await json("territorial/avaliacoes", `${primary}&month=2025-08`),
    {status:"AVAILABLE",attendanceCount:200,evaluations:20,source});
  const independent = {
    cnes:"9900001",ine:"9900000001",month:"2025-10",
    satisfaction:{attendanceCount:18,evaluations:0,source:{...source,coveredThrough:"2025-10-31"}},
  };
  assert.equal((await importComplements({ schema:complementSchema,records:[independent] })).status,200);
  assert.equal((await json("territorial/avaliacoes", `${primary}&month=2025-10`)).evaluations,0);
  const conflict={ ...records.at(-1), satisfaction:{attendanceCount:200,evaluations:21,source} };
  assert.equal((await importComplements({ schema:complementSchema,records:[conflict] })).status,400);
  const complemented = (await json("indicators", cvatQuery)).indicators.map(metric => result(metric, "2025-08"));
  assert.deepEqual(complemented.map(item => [item.status, item.source, item.value]), [
    ["READY", "COMPLEMENTO", 800 / 600], ["READY", "COMPLEMENTO", 8.55],
  ]);
  assert.equal((await importComplements({})).status, 400);
  assert.equal((await importComplements({ schema: complementSchema, records: [{
    cnes: "9900001", ine: "9900000001", month: "2025-08",
    publishedFinal: { system: "SIAPS", score: 7.25, source },
  }] })).status, 200);
  const published = (await json("indicators", cvatQuery)).indicators.map(metric => result(metric, "2025-08"));
  assert.deepEqual(published.map(item => item.value), [800 / 600, 7.25]);
  const verifiedComplements = readFileSync(complements);
  writeFileSync(complements, "{}");
  assert.equal(result((await json("indicators", cvatQuery)).indicators[0], "2025-08").status, "BLOCKED_BY_DATA_CONTRACT");
  assert.deepEqual(await json("territorial/avaliacoes", `${primary}&month=2025-08`),{status:"INVALID_SOURCE"});
  writeFileSync(complements, verifiedComplements);
  assert.deepEqual(await json("upa/unidades"),[{cnes:"9900003",name:"Pronto atendimento sintético"}]);
  // O perfil RBAC da enfermagem não tem a página da UPA: o servidor recusa as rotas de dados como a interface esconde a tela.
  const nurseUpaUnits = await nurseRequest("upa/unidades");
  assert.equal(nurseUpaUnits.status,403);
  assert.match((await nurseUpaUnits.json()).message,/perfil RBAC/);
  assert.equal((await nurseRequest("upa/classificacao?cnes=9900003&month=2025-10&view=dia")).status,403);
  assert.equal((await api("upa/classificacao","cnes=9900001&month=2025-10&view=dia")).status,403);
  assert.equal((await api("upa/classificacao","cnes=9900004&month=2025-10&view=dia")).status,403);
  const urgent = (await json("upa/classificacao","cnes=9900003&month=2025-10&view=dia")).rows;
  assert.deepEqual(urgent.map(row=>[row.period,row.classification,row.total]),[
    ["2025-10-12","PEC_ALTA",1],["2025-10-12","UPA_URGENTE",1],["2025-10-12",null,1],
  ]);
  const wait = (await json("upa/classificacao","cnes=9900003&month=2025-10&view=espera")).rows;
  assert.deepEqual(wait.map(row=>[row.measured,row.waitMinutes]),[[1,20],[0,null],[0,null]]);
  const months = (await json("upa/classificacao","cnes=9900003&month=2025-10&view=mes")).rows;
  assert.equal(months[0].period,"2025-09");
  assert.equal(months[0].label,"Não aguda");
  console.log("PASS Avaliação do atendimento e UPA: fontes, autorização, protocolos e intervalo de espera");
  assert.deepEqual(await json("saude-bucal/ceo/unidades"),[{cnes:"9900005",name:"CEO sintético"}]);
  // A enfermagem tem page:ceo no perfil RBAC, mas nenhum recurso do PEC num CEO: a lista de unidades vem vazia.
  assert.deepEqual(await (await nurseRequest("saude-bucal/ceo/unidades")).json(),[]);
  assert.equal((await nurseRequest("saude-bucal/ceo?cnes=9900005&month=2025-10")).status,403);
  assert.equal((await api("saude-bucal/ceo","cnes=9900006&month=2025-10")).status,403);
  assert.equal((await api("saude-bucal/ceo","cnes=9900005&month=2025-10&view=meta")).status,400);
  const ceo = await json("saude-bucal/ceo","cnes=9900005&month=2025-10");
  assert.deepEqual(ceo.unit,{cnes:"9900005",name:"CEO sintético"});
  assert.deepEqual(ceo.rows.map(row=>[row.code,row.cbo,row.professional,row.specialNeeds,row.quantity])
    .sort((a,b)=>`${a[0]}${a[3]}`.localeCompare(`${b[0]}${b[3]}`)),[
    ["0307010040","223208","Dentista CEO sintético",true,3],["0307030032","223208","Dentista CEO sintético",null,2],
    ["0307030059","223208","Dentista CEO sintético",false,5],["0414020138","223208","Dentista CEO sintético",false,4],
    ["0414020138","223208","Dentista CEO sintético",true,2],["0414020278","223208","Dentista CEO sintético",false,1],
  ]);
  assert.deepEqual((await json("saude-bucal/ceo","cnes=9900005&month=2025-09")).rows.map(row=>[row.code,row.quantity]),[["0414020278",7]]);
  console.log("PASS CEO: unidades, autorização, competência e marcação de necessidades especiais");
  for (const [code, value] of [["B2", 100], ["B3", 50], ["B5", 0], ["B6", 100], ["M1", 1.5]]) {
    const isM1 = code === "M1";
    const panel = isM1 ? multiPanel : dentalPanel;
    const metric = result(panel.indicators.find(item => item.code === code), "2025-10");
    assert.equal(metric.value, value, code);
    const rows = (await json("contributions", `${isM1 ? multi : dental}&month=2025-10&code=${code}`)).rows;
    assert.equal(rows.reduce((count, row) => count + row.numerator, 0), metric.numerator, code);
    assert.equal(rows.reduce((count, row) => count + row.denominator, 0), metric.denominator, code);
    if (code === "B2") {
      assert.deepEqual(rows.map(row => [row.numerator, row.denominator]), [[0, 1], [1, 1], [1, 0]]);
    }
  }
  assert.equal(result(multiPanel.indicators[1], "2025-10").status, "API_UNAVAILABLE");
  const territory = await json("indicators", `${primary}&month=2025-10&code=CVAT1&code=CVAT2&code=CVAT3&code=CVAT4`);
  const cvatMet = {};
  for (const [code, count] of [["CVAT1", 2], ["CVAT2", 1], ["CVAT3", 1], ["CVAT4", 1]]) {
    const metric = result(territory.indicators.find(item => item.code === code), "2025-10");
    assert.deepEqual([metric.status, metric.numerator, metric.denominator], ["READY", count, 3], code);
    const query = `${primary}&month=2025-10&code=${code}`;
    const cvatPayload = await json("contributions", query);
    const { rows } = cvatPayload;
    const counted = (await json("contributions", `${query}&contribution=counted`)).rows;
    const pending = (await json("contributions", `${query}&contribution=pending`)).rows;
    assert.equal(rows.reduce((total, row) => total + row.denominator, 0), metric.denominator, code);
    assert.deepEqual(counted, rows.filter(row => row.numerator === 1), code);
    assert.deepEqual(pending, rows.filter(row => row.numerator === 0), code);
    assert.equal(counted.length, metric.numerator, code);
    assert.equal(counted.length + pending.length, metric.denominator, code);
    assert.equal(rows.some(row => row.name === "Registro sintético 04"), false, code);
    assert.equal(cvatPayload.total, metric.denominator, code);
    assert.equal(typeof rows[0].birthDate, "string", code);
    assert(rows.every(row => /^[1-9]\d*$/.test(row.person)), code);
    cvatMet[code] = new Map(rows.map(row => [row.person, row.numerator === 1]));
    if (code === "CVAT4") {
      assert.equal(typeof rows[0].contactsCount, "number");
      assert.equal((await json("contributions", `${query}&search=Nome%20social`)).rows.length, 1);
    }
  }
  // Detalhe da linha: os quatro critérios batem com as listas, contatos por tipo, rota nominal auditada.
  const auditBeforeDetail = readFileSync("/run/acs-state/access-audit.ndjson", "utf8").split("\n").filter(Boolean).length;
  for (const person of cvatMet.CVAT1.keys()) {
    const detail = await json("contributions/detail", `${primary}&month=2025-10&person=${person}`);
    assert.deepEqual(detail.criteria.map(item => [item.code, item.met]),
      ["CVAT1", "CVAT2", "CVAT3", "CVAT4"].map(code => [code, cvatMet[code].get(person)]), person);
    assert.equal(detail.contacts.length, 7);
    assert.equal(detail.totalContacts, detail.contacts.reduce((sum, item) => sum + item.count, 0));
    assert(["Ausente", "Em dia", "Defasado"].length && typeof detail.individual.current === "boolean");
  }
  const auditAfterDetail = readFileSync("/run/acs-state/access-audit.ndjson", "utf8").split("\n").filter(Boolean);
  assert.equal(auditAfterDetail.length, auditBeforeDetail + cvatMet.CVAT1.size);
  assert(auditAfterDetail.at(-1).includes('"resource":"/local/contributions/detail"'));
  assert.equal((await api("contributions/detail", `${primary}&month=2025-10&person=999999999`)).status, 404);
  assert.equal((await api("contributions/detail", `${primary}&month=2025-10&person=abc`)).status, 400);
  assert.equal((await api("contributions/detail", `${primary}&month=2025-10&person=1&code=CVAT1`)).status, 400);
  for (const query of [`${dental}&month=2025-09&code=B2`, `${multi}&month=2025-09&code=M1`,
    `${primary}&month=2025-11&code=CVAT4`]) {
    const insufficientHistory = await api("contributions", query);
    assert.equal(insufficientHistory.status, 412, query);
    assert.equal(Object.hasOwn(await insufficientHistory.json(), "rows"), false);
  }
  assert.equal((await api("contributions", `${dental}&month=2025-10&code=C2`)).status, 403);
  assert.equal((await api("contributions", `${dental}&month=2025-10&code=C7`)).status, 403);
  assert.equal((await api("contributions", `${primary}&month=${directory.currentMonth}&code=C7`)).status, 412);
  assert.equal((await api("contributions", `${primary}&month=2025-08&code=C4`)).status, 412);
  assert.equal((await api("contributions", `${primary}&month=2025-08&code=C7`)).status, 412);
  assert.equal((await api("contributions", `${primary}&month=2025-10&code=C7&practice=Z`)).status, 400);
  assert.equal((await api("contributions", `${primary}&month=2025-10&code=C1&practice=A`)).status, 400);
  assert.equal((await api("contributions", `${primary}&month=2025-10&code=CVAT1&practice=A`)).status, 400);
  await careC2C7Checks({ origin, request, headers, api, json, directory });
  console.log("PASS SAW-02 21 códigos e CVAT5/6 sintéticos / SAW-03 conciliação determinística C2-C7 (Cenários A, B e C)");

  const cdp = await openChromium();
  ({ browser, socket } = cdp);
  await browserFlows({ ...cdp, origin, until, request, email, password, primary, dental, headers, api, nurseEmail, nursePassword, dentalPassword, sameUnitEmail, resetPassword });
  await labVitals({ ...cdp, until, email, password, primary });
  if (process.env.SUS_QA_SHOTS === "1") await captureShots({ ...cdp, until, email, password, primary });

  const identityDb = new pg.Client({ host: "fixture-pec", database: "esus", user: "postgres", password: process.env.SUS_FIXTURE_PEC_PASSWORD });
  await identityDb.connect();
  try {
    await identityDb.query("INSERT INTO tb_ator_papel VALUES (102,101,1,'LOTACAO'); INSERT INTO tb_lotacao VALUES (102,101,101,2,2,NULL); INSERT INTO rl_ator_papel_perfil VALUES (102,101)");
    assert.equal((await dentalRequest("roster?" + dental)).status, 200);
    await identityDb.query("UPDATE tb_lotacao SET dt_desativacao_lotacao='2000-01-01' WHERE co_ator_papel=101");
    assert.equal((await dentalRequest("roster?" + primary)).status, 403);
    assert.equal((await dentalRequest("roster?" + dental)).status, 200);
    await identityDb.query("DELETE FROM tb_perfil_recurso WHERE no_recurso IN ('Acompanhamentos/Cidadãos vinculados','Visualizar prontuário','Gestão de cadastros/Visualizar cadastro individual')");
    assert.equal((await dentalRequest("roster?" + dental)).status, 403);
    assert.equal((await dentalRequest("indicators?" + dental + "&month=2025-10&code=B2")).status, 200);
    await identityDb.query("UPDATE tb_usuario SET st_bloqueado_unificando_bases=1 WHERE co_seq_usuario=101");
    assert.equal((await dentalRequest("profile")).status, 401);
    assert.equal((await dentalLogin()).status, 403); // senha certa, vínculo PEC bloqueado: conta inativa, sem sessão
    await identityDb.query("UPDATE tb_usuario SET st_bloqueado_unificando_bases=NULL WHERE co_seq_usuario=101");
    assert.equal((await dentalLogin()).status, 204);
    await identityDb.query("UPDATE tb_usuario SET st_bloqueado=1 WHERE co_seq_usuario=101");
    assert.equal((await dentalRequest("profile")).status, 401);
    assert.equal((await dentalLogin()).status, 403); // senha certa, vínculo PEC bloqueado: conta inativa, sem sessão
    const audit = readFileSync("/run/acs-state/access-audit.ndjson", "utf8");
    assert(audit.includes('"result":"denied"'));
    assert(!audit.includes("52998224725") && !audit.includes("Registro sintético"));
  } finally { await identityDb.end(); }
  console.log("PASS revalidação em sessão existente, múltiplas lotações, transferência, revogação de recurso e bloqueio PEC");

  // Carregamento progressivo e cancelamento, com falhas injetadas só neste app de teste (SUS_QA_FAULTS=1):
  // o ranking do Dashboard demora 15 s e a qualidade de dados falha com 503.
  await stopApp(app);
  app = startApp({ ...process.env, SUS_ALLOWED_HOSTS: proxyHost, SUS_QA_FAULTS: "1",
    SUS_QA_DELAY_PATHS: "/local/gamification=15000", SUS_QA_FAIL_PATHS: "/local/quality=503" });
  await until("App de teste com falhas injetadas", async () => (await request("/healthz")).ok);
  await progressiveChecks({ ...cdp, login, email, password, primary });

  await stopApp(app);
  await dedaModelRuntimeChecks({ startApp, stopApp, until, request, origin, email, password, cdp });
  const database = new pg.Client({
    host: "fixture-pec", database: "esus", user: "postgres", password: process.env.SUS_FIXTURE_PEC_PASSWORD,
  });
  await database.connect();
  try {
    await database.query("GRANT CREATE ON DATABASE esus TO sus_analytics_web_anton254");
  } finally {
    await database.end();
  }
  app = startApp();
  await until("Liveness com permissão inadequada", async () => (await request("/healthz")).ok);
  assert.equal((await request("/readyz")).status, 503);
  console.log("PASS SAW-01 readiness recusa CREATE efetivo no banco do PEC");

  await stopApp(app);
  app = startApp({ ...process.env, SUS_PEC_HOST: "127.0.0.1" });
  await until("Liveness com a origem PEC indisponível", async () => (await request("/healthz")).ok);
  assert.equal((await request("/readyz")).status, 503);
  const isolatedSession = await login(password);
  assert.equal(isolatedSession.status, 204);
  const isolatedCookie = isolatedSession.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("/api/local/directory", { headers: { cookie: isolatedCookie } })).status, 503);
  const persistedNurse = await request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: nurseEmail, password: nursePassword }),
  });
  assert.equal(persistedNurse.status, 204);
  console.log("PASS persistência da conta de enfermagem após reinício");
  console.log("PASS SAW-01 origem indisponível: liveness 200, readiness e diretório 503");
  }
} finally {
  socket?.close();
  browser?.kill();
  await stopApp(app);
}
