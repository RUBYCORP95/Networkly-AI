import { test } from "node:test";
import assert from "node:assert/strict";
import { extractText } from "unpdf";
import { chooseDeliveryMode, deliveryLabel, deliveryModes, readDeliveryModes } from "../lib/crm/delivery-modes.mjs";
import { makeOrderPdf } from "../lib/crm/order-pdf.mjs";
import { receiptEmailHtml, receiptEmailText } from "../lib/crm/order-receipt.mjs";

test("delivery fees and labels are configurable and disabled choices cannot be newly selected", () => {
  const form = new FormData();
  for (const { id, label } of deliveryModes(null)) {
    form.set(id + "_label", label);
    form.set(id + "_fee", id === "relay" ? "4.90" : "0");
    if (id !== "pickup") form.set(id + "_active", "on");
  }
  const modes = readDeliveryModes(form);
  assert.equal(modes.find(mode => mode.id === "relay").cents, 490);
  assert.equal(chooseDeliveryMode("pickup", modes), undefined);
  assert.equal(chooseDeliveryMode("forged", modes), undefined);
  assert.deepEqual(chooseDeliveryMode("relay", modes), { id: "relay", label: "Point relais" });
  assert.equal(chooseDeliveryMode("", modes), null);
  const old = { id: "pickup", label: "Remise au bureau" };
  assert.deepEqual(chooseDeliveryMode("pickup", modes, old), old);
  form.set("relay_fee", "-10");
  assert.equal(readDeliveryModes(form), null);
});

test("saved delivery mode appears in the order email and PDF with the shipping fee", async () => {
  const order = { id: "11111111-1111-1111-1111-111111111111", order_date: "2026-12-03",
    seller: {}, buyer: {}, items: [], details: "Commande test", status: "confirmed", payment_status: "pending",
    total_cents: 5000, shipping_cents: 490, delivery_method: { id: "relay", label: "Relais <Centre>" } };
  assert.match(receiptEmailText(order), /Mode de livraison : Relais <Centre>/);
  assert.match(receiptEmailHtml(order), /Relais &lt;Centre&gt;/);
  const { text } = await extractText(await makeOrderPdf(order), { mergePages: true });
  assert.match(text, /Mode de livraison : Relais <Centre>/);
  assert.match(text, /4,90/);
  assert.equal(deliveryLabel({ meeting_delivery_mode: "grouped" }), "Livraison groupée chez un hôte");
  assert.equal(deliveryLabel({ catalogue_request_id: "request" }), "Livraison à domicile");
  assert.equal(deliveryLabel({ shipping_cents: 500 }), "");
});

test("custom delivery modes can be saved, selected and removed without losing historical choices", () => {
  const id = "custom-10000000-0000-0000-0000-000000000001";
  const form = new FormData();
  for (const { id, label } of deliveryModes(null)) {
    form.set(id + "_label", label);
    form.set(id + "_fee", "0");
    form.set(id + "_active", "on");
  }
  form.append("custom_id", id);
  form.set(id + "_label", "Coursier local");
  form.set(id + "_fee", "8,50");
  form.set(id + "_active", "on");
  const modes = deliveryModes(readDeliveryModes(form));
  assert.deepEqual(modes.at(-1), { id, label: "Coursier local", cents: 850, active: true });
  const choice = chooseDeliveryMode(id, modes);
  assert.deepEqual(choice, { id, label: "Coursier local" });
  assert.equal(chooseDeliveryMode(id, deliveryModes(null)), undefined);
  assert.deepEqual(chooseDeliveryMode(id, deliveryModes(null), choice), choice);
  form.append("custom_id", id);
  assert.equal(readDeliveryModes(form), null);
});
