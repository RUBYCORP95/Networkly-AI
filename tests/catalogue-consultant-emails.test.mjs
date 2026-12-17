import test from "node:test";
import assert from "node:assert/strict";
import { sendPendingCatalogueConsultantEmails, sendConsultantAlerts } from "../lib/crm/catalogue-consultant-emails.mjs";

test("notifies the consultant, deduplicates accepted sends and retries transient failures", async t => {
  const priorKey = process.env.BREVO_TRANSACTIONAL_API_KEY;
  process.env.BREVO_TRANSACTIONAL_API_KEY = "fixture";
  t.after(() => {
    if (priorKey === undefined) delete process.env.BREVO_TRANSACTIONAL_API_KEY;
    else process.env.BREVO_TRANSACTIONAL_API_KEY = priorKey;
  });

  const jobs = [
    { order_id: "order-1", order_number: "BC-001", recipient: "consultant@example.com", attempts: 1 },
    { order_id: "order-2", order_number: "BC-002", recipient: "consultant@example.com", attempts: 2 },
    { order_id: "order-3", order_number: "BC-003", recipient: "consultant@example.com", attempts: 1 },
    { order_id: "order-4", order_number: "BC-004", recipient: null, attempts: 1 },
  ];
  const payloads = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    const payload = JSON.parse(options.body);
    payloads.push(payload);
    if (payload.subject.endsWith("BC-002")) {
      return Response.json({ code: "duplicate_parameter", message: "Duplicate idempotency key" }, { status: 400 });
    }
    return new Response(null, { status: payload.subject.endsWith("BC-003") ? 429 : 201 });
  });
  const updates = new Map();
  const db = {
    from(table) {
      assert.equal(table, "crm_catalogue_consultant_emails");
      return {
        update(payload) {
          return {
            eq(column, value) {
              if (column === "order_id") updates.set(value, payload);
              return this;
            },
            async lte() { return { error: null }; },
          };
        },
      };
    },
    async rpc(name) {
      assert.equal(name, "claim_catalogue_consultant_emails");
      return { data: jobs };
    },
  };
  assert.deepEqual(await sendPendingCatalogueConsultantEmails(db), { sent: 2, failed: 1 });
  assert.equal(payloads.length, 3);
  assert.deepEqual(payloads[0].to, [{ email: "consultant@example.com" }]);
  assert.match(payloads[0].textContent, /\/consultant\/clients\?view=orders/);
  assert.equal(payloads[0].headers.IdempotencyKey, "order-1");
  assert.match(payloads[0].htmlContent, /Consulter les bons de commande/);
  assert.equal(updates.get("order-1").state, "sent");
  assert.equal(updates.get("order-2").state, "sent");
  assert.equal(updates.get("order-3").state, "queued");
  assert.ok(updates.get("order-3").next_at);
  assert.equal(updates.get("order-4").state, "failed");
});

test("consultant alerts link to the right section and retry without changing delivery ID", async t => {
  const prior = process.env.BREVO_TRANSACTIONAL_API_KEY;
  process.env.BREVO_TRANSACTIONAL_API_KEY = "fixture";
  t.after(() => {
    if (prior === undefined) delete process.env.BREVO_TRANSACTIONAL_API_KEY;
    else process.env.BREVO_TRANSACTIONAL_API_KEY = prior;
  });
  const jobs = ["account", "order", "pending", "accepted", "declined", "cancelled"]
    .map(event => ({ id: event, event, recipient: event + "@example.org", attempts: 1 }));
  const payloads = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    payloads.push(JSON.parse(options.body));
    return new Response(null, { status: payloads.length === 1 ? 503 : 201 });
  });
  const db = {
    from(table) {
      assert.equal(table, "consultant_alert_emails");
      return { update() { return this; }, eq() { return this; }, lte() { return this; } };
    },
    rpc(name) {
      assert.equal(name, "claim_consultant_alert_emails");
      return { data: jobs };
    },
  };
  assert.deepEqual(await sendConsultantAlerts(db), { sent: 5, failed: 0 });
  for (const [i, job] of jobs.entries()) {
    const path = i === 0 ? "/admin/consultants" : i === 1 ? "/consultant/clients?view=orders" : "/consultant/stock-equipe#demandes";
    assert.ok(payloads[i].textContent.endsWith(path));
    assert.deepEqual(payloads[i].to, [{ email: job.recipient }]);
  }
  jobs.splice(1);
  jobs[0].attempts++;
  assert.equal((await sendConsultantAlerts(db)).sent, 1);
  assert.equal(payloads.at(-1).headers.IdempotencyKey, payloads[0].headers.IdempotencyKey);
});
