import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { openChromium } from "./chromium.mjs";
import { origin, request, until } from "./harness.mjs";

const scope = { cnes: "9900001", ine: "9900000001" };
const ibge = "2902906";
const month = "2026-12";
const geometry = { type: "FeatureCollection", features: [{
  type: "Feature", properties: { layer: "municipio" },
  geometry: { type: "MultiPolygon", coordinates: [[[[-41, -15], [-40, -15], [-40, -14], [-41, -14], [-41, -15]]]] },
}] };

export async function migrationChecks(cookie) {
  const denied = createTRPCClient({ links: [httpBatchLink({
    url: `${origin}/api/trpc`, transformer: superjson,
  })] });
  await assert.rejects(denied.pecAgenda.list.query({ ...scope, month }), error => error.data?.code === "UNAUTHORIZED");
  await assert.rejects(denied.pecBoundary.municipalities.query(), error => error.data?.code === "UNAUTHORIZED");
  const forged = createTRPCClient({ links: [httpBatchLink({
    url: `${origin}/api/trpc`, transformer: superjson, headers: () => ({ cookie, origin: "https://example.test" }),
  })] });
  await assert.rejects(forged.pecAgenda.schedule.mutate({ ...scope, date: "2026-12-13", time: "08:00",
    durationMinutes: 30, workerId: "501", recipientId: "1" }), error => error.data?.code === "FORBIDDEN");
  await assert.rejects(forged.pecBoundary.propose.mutate({ ibge, source: "Malha municipal sintética",
    validFrom: "2026-01-01", validUntil: null, geojson: geometry }), error => error.data?.code === "FORBIDDEN");

  const userEmail = "agenda-permission@example.test";
  const temporaryPassword = randomBytes(24).toString("hex");
  const userCreated = await request("/api/local/users", { method: "POST",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ name: "Profissional sintético", email: userEmail, password: temporaryPassword,
      profession: "Enfermagem", cnes: scope.cnes }),
  });
  assert.equal(userCreated.status, 200);
  const userLogin = await request("/api/local/auth/login", { method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: userEmail, password: temporaryPassword }),
  });
  assert.equal(userLogin.status, 204);
  const userCookie = userLogin.headers.get("set-cookie").split(";")[0];
  const newPassword = randomBytes(24).toString("hex");
  const changed = await request("/api/local/auth/password", { method: "POST",
    headers: { cookie: userCookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ newPassword, confirmPassword: newPassword }),
  });
  assert.equal(changed.status, 200);
  const restricted = createTRPCClient({ links: [httpBatchLink({
    url: `${origin}/api/trpc`, transformer: superjson, headers: () => ({ cookie: userCookie, origin }),
  })] });
  await assert.rejects(restricted.pecBoundary.municipalities.query(), error => error.data?.code === "FORBIDDEN");
  await assert.rejects(restricted.pecAgenda.list.query({ ...scope, month }), error => error.data?.code === "FORBIDDEN");
  console.log("PASS permissões sintéticas: sessão, origem e usuário local sem escopo nominal");

  const client = createTRPCClient({ links: [httpBatchLink({
    url: `${origin}/api/trpc`, transformer: superjson, headers: () => ({ cookie, origin }),
  })] });
  const workers = await client.pecAgenda.workers.query(scope);
  assert(workers.rows.some(item => item.id === "501"));
  const people = await client.pecAgenda.people.mutate({ ...scope, query: "Registro sintético 01", page: 1 });
  assert(people.rows.some(item => item.id === "1"));
  const before = await client.pecAgenda.list.query({ ...scope, month });
  assert.equal(before.local.entries.length, 0);
  assert(before.pec.readOnly && before.pec.entries.some(item => item.worker.id === "501"));
  const fields = { ...scope, date: "2026-12-13", time: "09:00", durationMinutes: 30, workerId: "501", recipientId: "1" };
  const created = await client.pecAgenda.schedule.mutate(fields);
  assert.equal(created.revision, 1);
  await assert.rejects(client.pecAgenda.schedule.mutate(fields), error => error.data?.code === "CONFLICT");
  const moved = await client.pecAgenda.reschedule.mutate({ ...scope, ...created, date: "2026-12-14", time: "10:00", durationMinutes: 30, workerId: "501" });
  assert.equal(moved.revision, 2);
  await assert.rejects(client.pecAgenda.cancel.mutate({ ...scope, ...created }), error => error.data?.code === "CONFLICT");
  const current = await client.pecAgenda.list.query({ ...scope, month });
  assert(current.local.entries.some(item => item.id === created.id && item.date === "2026-12-14" && item.status === "SCHEDULED"));
  console.log("PASS API sintética: agenda, PEC somente leitura, sobreposição, reagendamento e revisão");

  const municipalities = await client.pecBoundary.municipalities.query();
  assert(municipalities.some(item => item.ibge === ibge));
  const proposed = await client.pecBoundary.propose.mutate({ ibge, source: "Malha municipal sintética", validFrom: "2026-01-01", validUntil: null, geojson: geometry });
  const detail = await client.pecBoundary.review.query({ ibge, id: proposed.id });
  assert.equal(detail.review.changes.length, 1);
  await assert.rejects(client.pecBoundary.publish.mutate({ ibge, id: proposed.id }), error => error.data?.code === "CONFLICT");
  await client.pecBoundary.approve.mutate({ ibge, id: proposed.id, approvalReference: "Ato sintético 001", attested: true });
  const published = await client.pecBoundary.publish.mutate({ ibge, id: proposed.id });
  assert.equal(published.revision, 1);
  const layer = await client.pecBoundary.layer.query(scope);
  assert.equal(layer.id, proposed.id);
  assert.equal(layer.geojson.features.length, 1);
  console.log("PASS API sintética: proposta, revisão, aprovação e publicação territorial");

  const cdp = await openChromium();
  try {
    await cdp.command("Network.enable");
    const token = cookie.split("=")[1];
    await cdp.command("Network.setCookie", { name: cookie.split("=")[0], value: token, url: origin, httpOnly: true, sameSite: "Strict" });
    await cdp.open(`/acs/agenda?cnes=${scope.cnes}&ine=${scope.ine}&month=${month}`);
    await cdp.see("Agenda de visitas");
    await until("visita local na tela", () => cdp.evaluate(`Boolean(document.querySelector('[aria-label="Visitas do SUS Analytics Web"] time[datetime="2026-12-14T10:00"]'))`));
    await cdp.see("Registros do PEC");
    await cdp.open("/territorio/malha");
    await cdp.see("Revisão da malha territorial");
    await until("prévia territorial", () => cdp.evaluate(`Boolean(document.querySelector('[aria-label="Prévia dos polígonos"]'))`));
    await cdp.open(`/territorio/malha-publicada?cnes=${scope.cnes}&ine=${scope.ine}`);
    await cdp.see("Malha territorial publicada");
    await until("malha publicada na tela", () => cdp.evaluate(`Boolean(document.querySelector('[aria-label="Perímetros publicados da equipe"]'))`));
    console.log("PASS Chromium sintético: agenda e malha publicada com revisão administrativa");
  } finally {
    cdp.socket.close(); cdp.browser.kill();
  }
  const cancelled = await client.pecAgenda.cancel.mutate({ ...scope, ...moved });
  assert.equal(cancelled.revision, 3);
  assert((await client.pecAgenda.list.query({ ...scope, month })).local.entries.some(item => item.id === created.id && item.status === "CANCELLED"));
  const rolledBack = await client.pecBoundary.rollback.mutate({ ibge, revision: 1 });
  assert.equal(rolledBack.revision, 2);
  assert.equal(await client.pecBoundary.layer.query(scope), null);
  console.log("PASS API sintética: cancelamento e reversão da malha por revisão");
}
