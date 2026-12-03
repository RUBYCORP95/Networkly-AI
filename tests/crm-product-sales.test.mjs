import { test } from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { allocateCents, productKey, productPeriod, productReport } from "../lib/crm/product-sales.mjs";
import { productExcel, productPdf } from "../lib/crm/product-sales-exports.js";
import { configuredMethods, orderPaymentMethods } from "../lib/crm/payment-links.mjs";
import { receiptEmailHtml, receiptEmailText } from "../lib/crm/order-receipt.mjs";

const perfume = { id: "1", title: "Parfum 029", reference: "029", format: "70 ml", unit_cents: 4000, quantity: 1, brand: "Chogan", category: "parfums" };
const small = { ...perfume, id: "2", format: "30 ml", unit_cents: 1800 };
const gift = { id: "3", title: "Échantillon", unit_cents: 0, quantity: 1 };
const order = (id, fields = {}) => ({ id, order_date: "2026-11-20", client_id: "client-a",
  status: "confirmed", payment_status: "paid", shipping_cents: 700, total_cents: 4000, items: [perfume], ...fields });

test("accumulates repeated purchases and distinct formats, using commercial dates and only one row per order", () => {
  const first = order("first", { order_date: "2026-09-10", created_at: "2026-12-01", host_session_id: "host", meeting_delivery_mode: "grouped" });
  const second = order("second", { host_session_id: "host", meeting_delivery_mode: "grouped" });
  const report = productReport([first, second, second, order("small", { items: [small], total_cents: 1800 })]);
  const large = report.rows.find(row => row.format === "70 ml");
  assert.equal(large.sold, 2);
  assert.equal(large.first, "2026-09-10");
  assert.equal(large.net, 8000);
  assert.equal(large.customers.size, 1);
  assert.equal(report.references, 2);
  assert.equal(report.totals.orders, 3);
  assert.equal(report.totals.net, 9800);
});

test("reconciles item and order discounts, spreads the global remainder, excludes shipping and counts gifts", () => {
  const discounted = { ...perfume, quantity: 2, discount: { type: "euros", amount: 1301 } };
  const promo = order("promo", { items: [discounted, small, gift], total_cents: 7998,
    order_discount: { type: "euros", amount: 501, applied_cents: 501 } });
  const report = productReport([promo]);
  assert.deepEqual(allocateCents(2, [1, 1, 1]), [1, 1, 0]);
  assert.equal(report.totals.net, 7998);
  assert.equal(report.totals.gross, 9800);
  assert.equal(report.totals.discount, 1802);
  assert.equal(report.totals.sold, 3);
  assert.equal(report.totals.gifted, 1);
  assert.equal(report.rows.find(row => row.key === productKey(gift)).net, 0);
});

test("updates edits and refunds, excludes cancelled and pending orders, counts paid but unprocessed separately", () => {
  const modified = order("edited", { items: [{ ...perfume, unit_cents: 3000, quantity: 2 }], total_cents: 6000, product_refund_cents: 1000 });
  const refunded = order("full", { product_refund_cents: 4000 });
  const cancelled = order("cancelled", { status: "cancelled" });
  const pending = order("pending", { status: "pending" });
  const unpaid = order("unpaid", { payment_status: "pending" });
  const report = productReport([modified, refunded, cancelled, pending, unpaid]);
  assert.equal(report.totals.sold, 2);
  assert.equal(report.totals.net, 5000);
  assert.equal(report.totals.refund, 5000);
  assert.equal(report.totals.orders, 1);
  assert.equal(report.totals.paidUnprocessed, 1);
  assert.equal(productReport([modified, refunded], { purchased: true }).totals.net, report.totals.net);
});

test("applies date presets, category, brand and reference filters before exporting filtered totals", async () => {
  assert.deepEqual(productPeriod({ period: "previous" }, "2026-01-03"), {
    period: "previous", start: "2025-12-01", end: "2025-12-31", invalid: false,
  });
  assert.equal(productPeriod({ period: "week" }, "2026-12-03").start, "2026-11-30");
  assert.equal(productPeriod({ period: "quarter" }, "2026-12-03").start, "2026-10-01");
  assert.equal(productPeriod({ period: "custom", from: "2026-12-03", to: "2026-11-01" }).invalid, true);
  const filters = { category: "parfums", brand: "Chogan", q: "029" };
  const report = { ...productReport([order("first"), order("gift", { items: [gift], total_cents: 0 })], filters),
    filters, period: productPeriod({ period: "month" }, "2026-11-25") };
  assert.equal(report.rows.length, 1);
  const excel = unzipSync(productExcel(report));
  const summary = strFromU8(excel["xl/worksheets/sheet1.xml"]);
  assert.match(summary, /CA net \(EUR\)/);
  assert.match(summary, /<v>40<\/v>/);
  assert.doesNotMatch(strFromU8(excel["xl/worksheets/sheet2.xml"]), /Échantillon/);
  const pdf = await PDFDocument.load(await productPdf(report));
  assert.equal(pdf.getTitle(), "TESAMI · Produits vendus");
  assert.equal(pdf.getPageCount(), 1);
});

test("retains old links and honours the active, default, order and explicit payment selection", () => {
  const legacy = { label: "Ancien PayPal", url: "https://example.org/pay" };
  const bank = { id: "bank", label: "Virement", type: "transfer", instructions: "IBAN\n<b>Banque</b>", active: true, default: true };
  const inactive = { id: "cash", label: "Espèces", type: "cash", instructions: "En personne", active: false };
  const methods = [legacy, bank, inactive];
  assert.equal(configuredMethods(methods)[0].url, legacy.url);
  assert.deepEqual(orderPaymentMethods(methods).map(row => row.id), ["bank"]);
  assert.deepEqual(orderPaymentMethods(methods, ["bank", "cash", "legacy:0"]).map(row => row.id), ["legacy:0", "bank"]);
  assert.deepEqual(orderPaymentMethods(methods, []), []);
  const unpaid = order("first", { buyer: {}, seller: {}, payment_status: "pending", payment_method_ids: ["bank"] });
  const text = receiptEmailText(unpaid, methods);
  assert.match(text, /Virement\nIBAN/);
  assert.doesNotMatch(text, /Ancien PayPal|Espèces/);
  const html = receiptEmailHtml(unpaid, methods);
  assert.match(html, /IBAN<br>&lt;b&gt;Banque&lt;\/b&gt;/);
  assert.doesNotMatch(receiptEmailText({ ...unpaid, status: "cancelled" }, methods), /IBAN|Merci d'indiquer/);
});

test("sends the selected link and instructions through the existing transactional mail transport", async t => {
  const { sendPendingOrderEmails } = await import("../lib/crm/order-emails.js");
  const previous = process.env.BREVO_TRANSACTIONAL_API_KEY;
  process.env.BREVO_TRANSACTIONAL_API_KEY = "fixture";
  t.after(() => {
    if (previous === undefined) delete process.env.BREVO_TRANSACTIONAL_API_KEY;
    else process.env.BREVO_TRANSACTIONAL_API_KEY = previous;
  });
  const queued = { ...order("email", { payment_status: "later" }), owner_id: "consultant", order_number: "BC-123",
    buyer: { email: "customer@example.test" }, seller: { email: "seller@example.test" },
    payment_method_ids: ["bank"], email_attempts: 1 };
  const writes = [];
  const query = {
    update(values) { writes.push(values); return this; },
    select() { return this; }, eq() { return this; },
    lte() { return Promise.resolve({ error: null }); },
    async maybeSingle() { return { data: { payment_links: [
      { id: "bank", label: "Virement", url: "https://example.test/pay", instructions: "IBAN TEST" },
      { id: "cash", label: "Espèces", instructions: "Sur place" },
    ] } }; },
  };
  const db = { from: () => query, rpc: async () => ({ data: [queued] }) };
  let payload;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    payload = JSON.parse(options.body);
    return new Response(null, { status: 201 });
  });
  assert.equal(await sendPendingOrderEmails(db), 1);
  assert.equal(writes.at(-1).email_state, "sent");
  assert.deepEqual(payload.to, [{ email: "customer@example.test" }]);
  assert.match(payload.textContent, /https:\/\/example\.test\/pay\nIBAN TEST/);
  assert.match(payload.htmlContent, /href="https:\/\/example\.test\/pay"/);
  assert.doesNotMatch(payload.textContent, /Sur place/);
});
