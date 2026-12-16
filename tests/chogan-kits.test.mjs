import test from "node:test";
import assert from "node:assert/strict";
import { kitFields, validId } from "../app/consultant/kits-chogan/model.mjs";

const fields = changes => kitFields(new URLSearchParams({
  title: " Kit ", city: " Lyon ", description: "Complet", price: "25,99", ...changes,
}));

test("prices in cents and only approved fields", () => {
  assert.deepEqual(fields({ owner_id: "other", contact_email: "other" }), {
    title: "Kit", city: "Lyon", description: "Complet", price_cents: 2599,
  });
  assert.equal(fields({ price: "12.5" }).price_cents, 1250);
});

test("reject incomplete listings, invalid prices and ids", () => {
  for (const price of ["0", "-1", "2.555", "1e2", "100000", ""]) assert.equal(fields({ price }), null);
  for (const key of ["title", "description", "city"]) assert.equal(fields({ [key]: " " }), null);
  assert.equal(validId("123"), false);
  assert.equal(validId(crypto.randomUUID()), true);
});
