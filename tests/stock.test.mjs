import test from "node:test";
import assert from "node:assert/strict";
import { distance } from "../lib/crm/stock-distance.mjs";
import { sendStockMail } from "../lib/crm/stock-mail.mjs";
test("Distance entre communes et absence de localisation", () => {
  const lyon = { lat: 45.758, lng: 4.8351 };
  assert.equal(distance(lyon, lyon), 0);
  assert.equal(distance(lyon, { lat: null, lng: null }), null);
  assert.equal(Math.round(distance(lyon, { lat: 48.857, lng: 2.352 })), 392);
});
function fixture() {
  const removed = [];
  const db = {
    rpc: async (name) => {
      assert.equal(name, "tesami_claim_mail");
      return {
        data: [{ id: "job", email: "test@example.org", event: "ready" }],
      };
    },
    from: (table) => ({
      delete: () => ({
        eq: (key, id) => {
          removed.push([table, key, id]);
          return {};
        },
      }),
    }),
  };
  return { db, removed };
}
test("L’envoi de stock conserve la clé de dédoublonnage et supprime le travail livré", async () => {
  const { db, removed } = fixture();
  await sendStockMail(db, "test", async (url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.headers.IdempotencyKey, "job");
    assert.match(body.textContent, /prêt à retirer/);
    assert.deepEqual(body.to, [{ email: "test@example.org" }]);
    return { ok: true };
  });
  assert.deepEqual(removed, [["tesami_mail", "id", "job"]]);
});
test("Une erreur temporaire préserve le message", async () => {
  const { db, removed } = fixture();
  await assert.rejects(
    sendStockMail(db, "test", async () => new Response("{}", { status: 503 })),
  );
  assert.deepEqual(removed, []);
});
