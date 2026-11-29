// Cenários determinísticos C2-C7 (A: fonte suficiente, B: insuficiência contratual, C: autorização/filtros/Deda).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import pg from "pg";
import { csvCell } from "../../../shared/local-csv.ts";

export const c27Esf = "cnes=9900007&ine=9900000005";
export const c27Eap = "cnes=9900007&ine=9900000006";

const resultFor = (metric, month) => metric.history.find(item => item.referenceMonth === month);

export async function careC2C7Checks(ctx) {
  const { origin, request, headers, api, json, directory } = ctx;
  const dental = "cnes=9900002&ine=9900000002";

  // Garante que em 9900001/2025-10 nenhum indicador C2-C7 retorna API_UNAVAILABLE ou 503.
  const octPanel = await json("indicators", `cnes=9900001&ine=9900000001&month=2025-10`);
  for (const code of ["C2", "C3", "C4", "C5", "C6", "C7"]) {
    const octMetric = resultFor(octPanel.indicators.find(item => item.code === code), "2025-10");
    assert.notEqual(octMetric?.status, "API_UNAVAILABLE", `${code} em 9900001/2025-10 não pode estar API_UNAVAILABLE`);
    const octRes = await api("contributions", `cnes=9900001&ine=9900000001&month=2025-10&code=${code}`);
    assert.notEqual(octRes.status, 503, `${code} nominal em 9900001/2025-10 não pode retornar 503`);
  }

  // ============================================================================
  // CENÁRIO A: 2026-08 (fonte suficiente) — HTTP 200 obrigatório + reconciliação exata
  // ============================================================================
  const esfPanel = await json("indicators", `${c27Esf}&month=2026-08`);
  const eapPanel = await json("indicators", `${c27Eap}&month=2026-08`);
  assert.equal(esfPanel.typeCode, "70");
  assert.equal(eapPanel.typeCode, "76");

  // Cards C2-C7 na eSF 9900000005 devem ser todos READY (HTTP 200) com valores conhecidos.
  // Nota de contrato: C2/C3 card.denominator é a contagem de pessoas/episódios (points/people = %),
  // enquanto C4/C5/C6 card.denominator é people * 100 (points / (people * 100) * 100 = %).
  const expectedCardsEsf = {
    C2: { numerator: 120, denominator: 2, nominalDenominatorSum: 200, value: 60 },
    C3: { numerator: 130, denominator: 4, nominalDenominatorSum: 400, value: 32.5 },
    C4: { numerator: 100, denominator: 200, nominalDenominatorSum: 200, value: 50 },
    C5: { numerator: 0, denominator: 100, nominalDenominatorSum: 100, value: 0 },
    C6: { numerator: 125, denominator: 5200, nominalDenominatorSum: 5200, value: (125 / 5200) * 100 },
  };
  for (const [code, expected] of Object.entries(expectedCardsEsf)) {
    const card = resultFor(esfPanel.indicators.find(item => item.code === code), "2026-08");
    assert.equal(card?.status, "READY", `Card ${code} em 2026-08 deve ser READY`);
    assert.equal(card.numerator, expected.numerator, `Card ${code} numerator`);
    assert.equal(card.denominator, expected.denominator, `Card ${code} denominator`);
    assert(Math.abs(card.value - expected.value) < 1e-6, `Card ${code} value=${card.value}`);

    // Carregar TODAS as páginas da lista nominal e reconciliar soma exata com o card.
    const allRows = [];
    let page = 1;
    let hasNext = true;
    let firstPayload;
    while (hasNext) {
      const payload = await json("contributions", `${c27Esf}&month=2026-08&code=${code}&page=${page}`);
      if (!firstPayload) firstPayload = payload;
      assert.equal(payload.teamType, "70", `${code} teamType`);
      assert.equal(payload.eapAutoCredit, false, `${code} eapAutoCredit`);
      allRows.push(...payload.rows);
      hasNext = payload.hasNextPage;
      page += 1;
    }
    assert.equal(allRows.length, firstPayload.total, `${code} total vs linhas coletadas`);
    assert.equal(allRows.reduce((s, r) => s + r.numerator, 0), card.numerator, `${code} soma numerador`);
    assert.equal(allRows.reduce((s, r) => s + r.denominator, 0), expected.nominalDenominatorSum, `${code} soma denominador`);
  }

  // Verificações normativas por indicador na eSF 9900000005:
  // C2: 201 completa (100, completed) e 202 em curso (20, ongoing; TSB 3224 excluído da antropometria C2-C)
  const c2List = await json("contributions", `${c27Esf}&month=2026-08&code=C2`);
  assert.equal(c2List.total, 2);
  const c201 = c2List.rows.find(r => r.name === "C2 Crianca Completa");
  const c202 = c2List.rows.find(r => r.name === "C2 Crianca Em Curso");
  assert.equal(c201?.numerator, 100);
  assert.equal(c201?.cohortStage, "completed");
  assert.deepEqual(c201?.practices.map(p => [p.id, p.status]), [
    ["A", "met"], ["B", "met"], ["C", "met"], ["D", "met"], ["E", "met"],
  ]);
  assert.equal(c202?.numerator, 20);
  assert.equal(c202?.cohortStage, "ongoing");
  assert.equal(c202?.motherName, "=1+1"); // btrim(no_mae) no SQL remove espaço inicial
  assert.equal(c202?.practices.find(p => p.id === "C")?.status, "pending");

  // C3: 204 completa (100, completed), 205 dum IS NULL + IG (10, ongoing), 215 2 ciclos sem fusão (10 completed + 10 ongoing), 206 aborto excluída
  const c3List = await json("contributions", `${c27Esf}&month=2026-08&code=C3`);
  assert.equal(c3List.total, 4);
  assert.equal(c3List.rows.some(r => r.name.includes("Aborto")), false, "Aborto deve ser excluído de C3");
  const c3_204 = c3List.rows.find(r => r.name === "C3 Gestante Completa");
  assert.equal(c3_204?.numerator, 100);
  assert.equal(c3_204?.cohortStage, "completed");
  assert.equal(c3_204?.practices.length, 11, "C3 tem exatamente práticas A..K (sem L)");
  assert(c3_204?.practices.every(p => p.status === "met"), "204 atende A..K (incl. 3224 PA, E < 30d e odonto)");
  const c3_205 = c3List.rows.find(r => r.name === "C3 Gestante IG Sem DUM");
  assert.equal(c3_205?.numerator, 10);
  assert.equal(c3_205?.cohortStage, "ongoing");
  assert.equal(c3_205?.practices.find(p => p.id === "A")?.status, "met");
  const c3_215 = c3List.rows.filter(r => r.name === "C3 Gestante Dois Ciclos");
  assert.equal(c3_215.length, 2, "Ciclos sucessivos sem dt_desfecho não devem fundir");
  assert.deepEqual(c3_215.map(r => r.cohortStage).sort(), ["completed", "ongoing"]);

  // C4: 208 (HbA1c por CBO 223415 em >=2026-07 -> 100 pts) e 209 (consulta fora 6m e PA só ACS 515105 -> 0 pts)
  const c4List = await json("contributions", `${c27Esf}&month=2026-08&code=C4`);
  assert.equal(c4List.total, 2);
  assert.equal(c4List.rows.find(r => r.name === "C4 C6 Diabetes Idoso Comp")?.numerator, 100);
  const c4_209 = c4List.rows.find(r => r.name === "C4 C5 C6 Borda ACS");
  assert.equal(c4_209?.numerator, 0);
  assert.equal(c4_209?.motherName, "\n=1+1");
  // Proteção csvCell contra fórmulas com espaço/newline inicial
  assert.equal(csvCell(" =1+1"), "\"' =1+1\"");
  assert.equal(csvCell(c202.motherName), "\"'=1+1\"");
  assert.equal(csvCell(c4_209.motherName), "\"'\n=1+1\"");

  // C6: paginação real (52 elegíveis -> pág 1 = 50 hasNextPage=true, pág 2 = 2 hasNextPage=false) + transcrição + doses
  const c6Page1 = await json("contributions", `${c27Esf}&month=2026-08&code=C6&page=1`);
  const c6Page2 = await json("contributions", `${c27Esf}&month=2026-08&code=C6&page=2`);
  assert.equal(c6Page1.total, 52);
  assert.equal(c6Page1.rows.length, 50);
  assert.equal(c6Page1.hasNextPage, true);
  assert.equal(c6Page2.rows.length, 2);
  assert.equal(c6Page2.hasNextPage, false);
  const c6_208 = c6Page1.rows.find(r => r.name === "C4 C6 Diabetes Idoso Comp");
  assert.equal(c6_208?.numerator, 100);
  assert.equal(c6_208?.practices.find(p => p.id === "influenza")?.status, "met");
  const c6_209 = c6Page1.rows.find(r => r.name === "C4 C5 C6 Borda ACS");
  assert.equal(c6_209?.numerator, 25);
  assert.equal(c6_209?.practices.find(p => p.id === "consultation")?.status, "met");
  assert.equal(c6_209?.practices.find(p => p.id === "visits")?.status, "pending");

  // C7: 0201020084 no MIP (214), 0202100251 60m >= 2026-01 (211), not_applicable (212), fora de janela (213),
  // e reconciliação ponderada exata 20/30/30/20 via practiceSummary e filtros por prática!
  const c7Card = resultFor(esfPanel.indicators.find(item => item.code === "C7"), "2026-08");
  assert.equal(c7Card?.status, "READY");
  const c7List = await json("contributions", `${c27Esf}&month=2026-08&code=C7`);
  assert.deepEqual(c7List.practiceSummary, {
    A: { weight: 20, eligible: 7, met: 2 },
    B: { weight: 30, eligible: 1, met: 1 },
    C: { weight: 30, eligible: 8, met: 1 },
    D: { weight: 20, eligible: 2, met: 1 },
  });
  const expectedC7Value = (2 / 7) * 20 + (1 / 1) * 30 + (1 / 8) * 30 + (1 / 2) * 20;
  assert(Math.abs(c7Card.value - expectedC7Value) < 1e-6, `C7 ponderado esperado=${expectedC7Value}, obtido=${c7Card.value}`);
  // Reconciliação por prática via filtro API:
  for (const [practice, expTotal, expMet] of [["A", 7, 2], ["B", 1, 1], ["C", 8, 1], ["D", 2, 1]]) {
    const allP = await json("contributions", `${c27Esf}&month=2026-08&code=C7&practice=${practice}`);
    const metP = await json("contributions", `${c27Esf}&month=2026-08&code=C7&practice=${practice}&contribution=counted`);
    const pendP = await json("contributions", `${c27Esf}&month=2026-08&code=C7&practice=${practice}&contribution=pending`);
    assert.equal(allP.total, expTotal, `C7 practice=${practice} total`);
    assert.equal(metP.total, expMet, `C7 practice=${practice} met`);
    assert.equal(pendP.total, expTotal - expMet, `C7 practice=${practice} pending`);
  }
  const c7_211 = c7List.rows.find(r => r.name === "C7 Mulher 55a HPV60m Mam");
  assert.deepEqual([c7_211?.numerator, c7_211?.denominator], [3, 3]);
  assert.equal(c7_211?.practices.find(p => p.id === "B")?.status, "not_applicable");
  const c7_212 = c7List.rows.find(r => r.name === "C7 Menina 14a HPV4");
  assert.deepEqual([c7_212?.numerator, c7_212?.denominator], [1, 2]);
  assert.equal(c7_212?.practices.find(p => p.id === "A")?.status, "not_applicable");
  assert.equal(c7_212?.practices.find(p => p.id === "D")?.status, "not_applicable");
  const c7_214 = c7List.rows.find(r => r.name === "C7 Mulher 58a Autocoleta");
  assert.deepEqual([c7_214?.numerator, c7_214?.denominator], [1, 3]);
  assert.equal(c7_214?.practices.find(p => p.id === "A")?.status, "met");

  // Filtros search e area na eSF
  assert.equal((await json("contributions", `${c27Esf}&month=2026-08&code=C7&search=Autocoleta`)).total, 1);
  assert.equal((await json("contributions", `${c27Esf}&month=2026-08&code=C7&area=02`)).total, 2);

  // eAP 76 (9900000006): crédito normativo sem eventos de visita + flag eapAutoCredit
  const c2Eap = await json("contributions", `${c27Eap}&month=2026-08&code=C2`);
  assert.equal(c2Eap.teamType, "76");
  assert.equal(c2Eap.eapAutoCredit, true);
  assert.equal(c2Eap.rows[0]?.numerator, 40);
  assert.equal(c2Eap.rows[0]?.practices.find(p => p.id === "D")?.status, "met");
  assert.equal(c2Eap.rows[0]?.practices.find(p => p.id === "D")?.eapAutoCredit, true);
  assert.equal(c2Eap.rows[0]?.practices.find(p => p.id === "C")?.eapAutoCredit, undefined);

  const c3Eap = await json("contributions", `${c27Eap}&month=2026-08&code=C3`);
  assert.equal(c3Eap.eapAutoCredit, true);
  assert.equal(c3Eap.rows[0]?.numerator, 28);
  assert.equal(c3Eap.rows[0]?.practices.find(p => p.id === "E")?.eapAutoCredit, true);
  assert.equal(c3Eap.rows[0]?.practices.find(p => p.id === "J")?.eapAutoCredit, true);

  const c5EapCard = resultFor(eapPanel.indicators.find(item => item.code === "C5"), "2026-08");
  assert.equal(c5EapCard?.status, "READY");
  assert.equal(c5EapCard.value, 75);
  const c5EapList = await json("contributions", `${c27Eap}&month=2026-08&code=C5`);
  assert.equal(c5EapList.eapAutoCredit, true);
  assert.equal(c5EapList.rows[0]?.numerator, 75);
  assert.equal(c5EapList.rows[0]?.practices.find(p => p.id === "visits")?.eapAutoCredit, true);
  console.log("PASS Cenário A (2026-08): HTTP 200 C2-C7, reconciliação Card×Lista (C7 20/30/30/20), paginação C6 (52), eAP 76 e bordas M1");

  // ============================================================================
  // CENÁRIO B: Insuficiência contratual exata (2026-09, 2026-10 e REVOKE SELECT isolado)
  // ============================================================================
  const sepPanel = await json("indicators", `${c27Esf}&month=2026-09`);
  const octInsufficientPanel = await json("indicators", `${c27Esf}&month=2026-10`);
  for (const code of ["C2", "C3", "C4", "C5", "C6", "C7"]) {
    const sepCard = resultFor(sepPanel.indicators.find(item => item.code === code), "2026-09");
    assert.equal(sepCard?.status, "MISSING_REQUIRED_CRITERIA", `Card ${code} em 2026-09 deve ser MISSING_REQUIRED_CRITERIA`);
    const sepList = await api("contributions", `${c27Esf}&month=2026-09&code=${code}`);
    assert.equal(sepList.status, 412, `Nominal ${code} em 2026-09 deve ser 412`);
    assert.equal(sepList.headers.get("cache-control"), "no-store");
    assert.equal(Object.hasOwn(await sepList.json(), "rows"), false);

    const octCard = resultFor(octInsufficientPanel.indicators.find(item => item.code === code), "2026-10");
    assert.equal(octCard?.status, "NO_DATA", `Card ${code} em 2026-10 deve ser NO_DATA`);
    const octList = await api("contributions", `${c27Esf}&month=2026-10&code=${code}`);
    assert.equal(octList.status, 412, `Nominal ${code} em 2026-10 deve ser 412`);
    assert.equal(Object.hasOwn(await octList.json(), "rows"), false);
  }

  // Teste isolado de API_UNAVAILABLE (200 no card, 503 na nominal) via REVOKE SELECT temporário
  const revokeDb = new pg.Client({
    host: "fixture-pec", database: "esus", user: "postgres", password: process.env.SUS_FIXTURE_PEC_PASSWORD,
  });
  await revokeDb.connect();
  try {
    await revokeDb.query("REVOKE SELECT ON tb_fat_atd_ind_problemas FROM sus_analytics_web_anton254");
    const revokedPanel = await json("indicators", `${c27Esf}&month=2026-08&code=C4&code=C5&code=C7`);
    assert.equal(resultFor(revokedPanel.indicators.find(i => i.code === "C4"), "2026-08")?.status, "API_UNAVAILABLE");
    assert.equal(resultFor(revokedPanel.indicators.find(i => i.code === "C5"), "2026-08")?.status, "API_UNAVAILABLE");
    assert.equal(resultFor(revokedPanel.indicators.find(i => i.code === "C7"), "2026-08")?.status, "READY");
    assert.equal((await api("contributions", `${c27Esf}&month=2026-08&code=C4`)).status, 503);
    assert.equal((await api("contributions", `${c27Esf}&month=2026-08&code=C5`)).status, 503);
  } finally {
    await revokeDb.query("GRANT SELECT ON tb_fat_atd_ind_problemas TO sus_analytics_web_anton254");
    await revokeDb.end();
  }
  console.log("PASS Cenário B: 2026-09 (MISSING_REQUIRED_CRITERIA + 412), 2026-10 (NO_DATA + 412) e REVOKE SELECT isolado (API_UNAVAILABLE + 503)");

  // ============================================================================
  // CENÁRIO C: Autorização (71, assignment.ine, reports-export), filtros inválidos, Deda
  // ============================================================================
  // eSB 71 recusada em C2..C7
  for (const code of ["C2", "C3", "C4", "C5", "C6", "C7"]) {
    assert.equal((await api("contributions", `${dental}&month=2026-08&code=${code}`)).status, 403, `eSB 71 ${code}`);
  }
  // Competência aberta / < 2025-10 / fora do intervalo / filtros inválidos
  assert.equal((await api("contributions", `${c27Esf}&month=${directory.currentMonth}&code=C4`)).status, 412);
  assert.equal((await api("contributions", `${c27Esf}&month=2025-08&code=C5`)).status, 412);
  assert.equal((await api("contributions", `${c27Esf}&month=2024-12&code=C4`)).status, 400);
  assert.equal((await api("contributions", `${c27Esf}&month=2026-08&code=C7&area=XYZ`)).status, 400);
  assert.equal((await api("contributions", `${c27Esf}&month=2026-08&code=C7&contribution=other`)).status, 400);
  assert.equal((await api("contributions", `${c27Esf}&month=2026-08&code=C7&page=0`)).status, 400);

  // Profissionais com assignment.ine (121 = só 9900000005; 122 = 9900000005 e 9900000006)
  const registerAs = (cpf, mail, pass) => request("/api/local/auth/register", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ cpf, email: mail, password: pass }),
  });
  const loginAs = (mail, pass) => request("/api/local/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: mail, password: pass }),
  });
  const adminPost = (path, body) => request(`/api/local/${path}`, {
    method: "POST", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const enf05Mail = "enf05.c27@example.test";
  const enfMultiMail = "enfmulti.c27@example.test";
  const enfPass = randomBytes(24).toString("hex");
  assert.equal((await registerAs("09900012100", enf05Mail, enfPass)).status, 202);
  assert.equal((await registerAs("09900012291", enfMultiMail, enfPass)).status, 202);
  const allUsers = await json("users");
  const u05 = allUsers.find(u => u.email === enf05Mail);
  const uMulti = allUsers.find(u => u.email === enfMultiMail);
  assert(u05 && uMulti);
  assert.equal((await adminPost(`users/${u05.id}/approve`, { identityConfirmed: true })).status, 200);
  assert.equal((await adminPost(`users/${uMulti.id}/approve`, { identityConfirmed: true })).status, 200);
  const s05 = await loginAs(enf05Mail, enfPass);
  const sMulti = await loginAs(enfMultiMail, enfPass);
  assert.equal(s05.status, 204);
  assert.equal(sMulti.status, 204);
  const c05 = s05.headers.get("set-cookie").split(";")[0];
  const cMulti = sMulti.headers.get("set-cookie").split(";")[0];
  const as05 = (path, extraHeaders = {}) => request(`/api/local/${path}`, { headers: { cookie: c05, ...extraHeaders } });
  const asMulti = (path) => request(`/api/local/${path}`, { headers: { cookie: cMulti } });

  // Isolamento por assignment.ine
  assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4`)).status, 200);
  assert.equal((await as05(`contributions?${c27Eap}&month=2026-08&code=C5`)).status, 403);
  assert.equal((await as05(`roster?${c27Eap}`)).status, 403);
  assert.equal((await as05(`acs/timeline?${c27Eap}&month=2025-10`)).status, 403);
  assert.equal((await as05(`acs/timeline?cnes=9900007&month=2025-10`)).status, 200, "1 ine único auto-injetado");
  assert.equal((await asMulti(`acs/timeline?cnes=9900007&month=2025-10`)).status, 403, "2+ ines sem lotação de unidade bloqueia omissão");
  assert.equal((await asMulti(`acs/timeline?${c27Esf}&month=2025-10`)).status, 200);

  // Bloqueio 403 de export=csv sem feature:reports-export (incl. ?export=CSV e X-Export-Format: csv)
  const rbac = await json("rbac");
  const withoutExport = rbac.matrix.enfermeiro.filter(p => p !== "feature:reports-export");
  assert.equal((await request("/api/local/rbac/enfermeiro", {
    method: "PUT", headers: { ...headers, origin, "content-type": "application/json" },
    body: JSON.stringify({ permissions: withoutExport }),
  })).status, 200);
  try {
    assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4`)).status, 200);
    assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4&export=csv`)).status, 403);
    assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4&export=CSV`)).status, 403);
    assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4`, { "X-Export-Format": "csv" })).status, 403);
  } finally {
    assert.equal((await request("/api/local/rbac/enfermeiro/reset", {
      method: "POST", headers: { ...headers, origin, "content-type": "application/json" }, body: JSON.stringify({}),
    })).status, 200);
  }
  assert.equal((await as05(`contributions?${c27Esf}&month=2026-08&code=C4&export=csv`)).status, 200);
  const auditTrail = readFileSync("/run/acs-state/access-audit.ndjson", "utf8");
  assert(auditTrail.includes('"ine":"9900000006"'), "Auditoria deve registrar ine negado");
  assert(auditTrail.includes('"export":"csv"'), "Auditoria deve registrar export=csv");

  // Deda API: pergunta sintética "Como exporto o relatório de produção?" com conteúdo útil, link no escopo e sem vazamento
  const dedaTurn = await request("/api/local/deda/turns", {
    method: "POST", headers: { cookie: c05, origin, "content-type": "application/json" },
    body: JSON.stringify({ message: "Como exporto o relatório de produção?", path: "/relatorios/producao", search: `?${c27Esf}&competencia=2026-08` }),
  });
  assert.equal(dedaTurn.status, 200);
  const dedaAnswer = await dedaTurn.json();
  assert.match(dedaAnswer.message?.content ?? "", /Relatórios.*Produção|Produção/i);
  assert(
    dedaAnswer.message?.links?.some(link =>
      link.href?.startsWith("/relatorios/producao?")
      && link.href.includes("cnes=9900007")
      && link.href.includes("ine=9900000005")
    ),
    `Link Deda esperado em /relatorios/producao com cnes=9900007&ine=9900000005, obtido: ${JSON.stringify(dedaAnswer.message?.links)}`,
  );
  assert.doesNotMatch(dedaAnswer.message.content, /\/srv\/|\/home\/|postgres|localhost|qwen|glm|z\.ai/i);
  console.log("PASS Cenário C: eSB 403, assignment.ine 403, feature:reports-export 403, auditoria ine+csv e Deda relatório de produção");
}

// Teste runtime real com provedor de modelo mockado (SUS_DEDA_MODEL_URL): 429 concorrência,
// aborto HTTP/browser ("Parar"), liberação de activeTurns, fallback de erro 500 e sanitização.
export async function dedaModelRuntimeChecks(ctx) {
  const { startApp, stopApp, until, request, origin, email, password, cdp } = ctx;
  let mode = "slow";
  let slowStarted = 0;
  let serverAborts = 0;
  let releaseSlow;
  const mockServer = createServer((req, res) => {
    if (req.url === "/api/chat" && req.method === "POST") {
      req.resume();
      if (mode === "error") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "internal failure /srv/secret" }));
        return;
      }
      if (mode === "leak") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: { content: "Veja /srv/projects/dm-hub com qwen3:8b em postgres" } }));
        return;
      }
      if (mode === "fast") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: { content: "Abra Relatórios e clique em Exportar CSV." } }));
        return;
      }
      slowStarted += 1;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: { content: "Resposta após espera controlada." } }));
      }, 4_000);
      releaseSlow = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: { content: "Resposta liberada." } }));
      };
      res.on("close", () => {
        if (!settled && !res.writableEnded) {
          settled = true;
          clearTimeout(timer);
          serverAborts += 1;
        }
      });
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => mockServer.listen(0, "127.0.0.1", resolve));
  const address = mockServer.address();
  const mockUrl = `http://127.0.0.1:${address.port}`;
  let dedaApp = startApp({ ...process.env, SUS_DEDA_MODEL_URL: mockUrl });
  try {
    await until("App Deda mockado pronto", async () => (await request("/healthz")).ok);
    const session = await request("/api/local/auth/login", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(session.status, 204);
    const cookie = session.headers.get("set-cookie").split(";")[0];

    // 1. Concorrência 429 e cancelamento via AbortController (libera activeTurns imediatamente)
    // Usa pergunta que aciona modelAnswer (sem cair em structuredAnswer/scheduleQuestion)
    mode = "slow";
    const ctrl = new AbortController();
    const slowTurn = request("/api/local/deda/turns", {
      method: "POST", signal: ctrl.signal,
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ message: "Como interpreto este painel?", path: "/relatorios/producao" }),
    }).catch(err => err);
    let saw429 = false;
    await until("Turno lento em andamento", async () => {
      const concurrent = await request("/api/local/deda/turns", {
        method: "POST", headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify({ message: "Segunda pergunta simultânea", path: "/equipes" }),
      });
      if (concurrent.status === 429) saw429 = true;
      return saw429 && slowStarted >= 1;
    });
    ctrl.abort();
    await slowTurn;
    await until("Aborto propagado ao provedor", () => serverAborts >= 1);

    // 2. Fallback de erro 500 e sanitização de resposta com vazamento
    mode = "error";
    const errRes = await request("/api/local/deda/turns", {
      method: "POST", headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ message: "Como interpreto este painel?", path: "/relatorios/producao" }),
    });
    assert.equal(errRes.status, 200);
    const errBody = await errRes.json();
    assert.match(errBody.message.content, /Não consegui responder agora/);
    assert.doesNotMatch(errBody.message.content, /\/srv\/|secret|500|qwen/i);

    mode = "leak";
    const leakRes = await request("/api/local/deda/turns", {
      method: "POST", headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ message: "Como interpreto este painel?", path: "/relatorios/producao" }),
    });
    assert.equal(leakRes.status, 200);
    const leakBody = await leakRes.json();
    assert.match(leakBody.message.content, /Posso orientar você pelo menu do aplicativo/);
    assert.doesNotMatch(leakBody.message.content, /\/srv\/|qwen|postgres/i);

    // 3. Cancelamento pelo botão "Parar" no Chromium + resposta após aborto
    const { evaluate, open, see, click } = cdp;
    await evaluate("fetch('/api/local/auth/logout', { method: 'POST' }).then(r => r.status)").catch(() => undefined);
    await open("/login");
    await see("Use seu e-mail e senha");
    await evaluate(`(() => {
      const form = document.querySelector('form');
      form.email.value = ${JSON.stringify(email)};
      form.password.value = ${JSON.stringify(password)};
      form.requestSubmit();
    })()`);
    await until("Autenticado para Deda no browser", () => evaluate("location.pathname !== '/login'"));
    await open(`/relatorios/producao?${c27Esf}&competencia=2026-08`);
    await click('button[aria-label="Abrir o painel da Deda IA"]');
    await see("Nesta tela: Relatórios");
    await until("Doca Deda estabilizada", () => evaluate(`(() => {
      const dock = document.querySelector('aside[aria-label="Deda IA"]');
      if (!dock) return false;
      const tx = new DOMMatrixReadOnly(getComputedStyle(dock).transform).m41;
      return Math.abs(tx) < 0.5;
    })()`));

    mode = "slow";
    const setDedaInput = (value) => evaluate(`(() => {
      const field = document.querySelector('[aria-label="Mensagem para a Deda IA"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, ${JSON.stringify(value)});
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await setDedaInput("Como interpreto este painel?");
    await click('button[aria-label="Enviar"]');
    await click('button[aria-label="Parar a resposta"]');
    await see("Resposta interrompida");

    mode = "fast";
    await setDedaInput("Como interpreto este painel?");
    await click('button[aria-label="Enviar"]');
    await see("Abra Relatórios e clique em Exportar CSV.");
    assert.equal(await evaluate("Boolean(document.body.innerText.includes('/srv/'))"), false);
    releaseSlow?.();
    console.log("PASS Deda runtime: 429 concorrência, aborto API + botão Parar no browser, fallback 500 e sanitização");
  } finally {
    await stopApp(dedaApp);
    mockServer.close();
  }
}
