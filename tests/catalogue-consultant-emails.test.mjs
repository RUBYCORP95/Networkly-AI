import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { sendPendingNotificationEmails } from "../lib/notifications/worker.mjs";

test("sends catalogue receipts, records provider declines and retries transient failures", async t => {
  const priorKey = process.env.BREVO_TRANSACTIONAL_API_KEY;
  process.env.BREVO_TRANSACTIONAL_API_KEY = "fixture";
  t.after(() => {
    if (priorKey === undefined) delete process.env.BREVO_TRANSACTIONAL_API_KEY;
    else process.env.BREVO_TRANSACTIONAL_API_KEY = priorKey;
  });

  const base = {
    order_id: "order-1", consultant_id: "consultant-1", email: "consultant@example.test", attempts: 1,
    title: "Nouvelle commande catalogue", message: "Client <A> a passé commande",
    audience: "consultant", type: "catalogue", action_url: "/consultant/clients?view=orders&order=order-1",
  };
  const jobs = [
    { ...base, id: "consultant" },
    { ...base, id: "customer", audience: "customer" },
    { ...base, id: "duplicate" },
    { ...base, id: "retry" },
    { ...base, id: "exhausted", attempts: 5 },
    { ...base, id: "provider-denied" },
    { ...base, id: "missing", email: null },
  ];
  const order = {
    id: "order-1", order_number: "BC-001", created_at: "2026-12-04T15:00:00Z",
    buyer: { name: "Client <A>", email: "client@example.test" }, seller: { name: "Alice Exemple" },
    items: [{ label: "Article", unit_cents: 500, quantity: 2 }],
    total_cents: 1000, shipping_cents: 200, status: "pending", payment_status: "pending",
  };
  const payloads = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    const payload = JSON.parse(options.body);
    const id = payload.headers.idempotencyKey.replace("tesami-notification-", "");
    assert.equal(typeof payload.htmlContent, "string");
    assert.equal(payload.textContent, undefined);
    payloads.set(id, payload);
    if (id === "duplicate") {
      return Response.json({ code: "duplicate_parameter", message: "Duplicate idempotency key" }, { status: 400 });
    }
    if (id === "provider-denied") {
      return Response.json({ code: "permission_denied", message: "Provider private details" }, { status: 403 });
    }
    return new Response(null, { status: ["retry", "exhausted"].includes(id) ? 429 : 201 });
  });
  const updates = new Map();
  const db = {
    from(table) {
      if (table === "crm_orders") return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() { return { data: order }; },
      };
      assert.equal(table, "notification_emails");
      return {
        update(payload) {
          return {
            eq(column, value) {
              if (column === "id") updates.set(value, payload);
              return this;
            },
            gte() { return this; },
            async lte() { return { error: null }; },
          };
        },
      };
    },
    async rpc(name) {
      assert.equal(name, "claim_notification_emails");
      return { data: jobs };
    },
  };
  assert.deepEqual(await sendPendingNotificationEmails(db), { sent: 3, failed: 3 });
  assert.equal(payloads.size, 6);
  const consultant = payloads.get("consultant");
  assert.deepEqual(consultant.to, [{ email: "consultant@example.test" }]);
  assert.match(consultant.htmlContent, /notification-commande\/order-1/);
  assert.match(consultant.htmlContent, /Client &lt;A&gt;/);
  assert.equal(consultant.attachment[0].name, "BC-001.pdf");
  assert.ok((await PDFDocument.load(Buffer.from(consultant.attachment[0].content, "base64"))).getPageCount() >= 1);
  assert.deepEqual(payloads.get("customer").to, [{ email: "client@example.test" }]);
  assert.match(payloads.get("customer").htmlContent, /Alice Exemple/);
  assert.equal(payloads.get("customer").attachment, undefined);
  assert.equal(updates.get("duplicate").state, "sent");
  assert.equal(updates.get("retry").state, "queued");
  assert.ok(updates.get("retry").next_at);
  assert.equal(updates.get("exhausted").state, "failed");
  assert.equal(updates.get("provider-denied").last_error, "Brevo HTTP 403 · permission_denied");
  assert.match(updates.get("missing").last_error, /destinataire/);
});
