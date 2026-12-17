import test from "node:test";
import assert from "node:assert/strict";
import { notificationFeed } from "../lib/consultant/notifications.mjs";

function database(admin = false) {
  const tables = {
    crm_orders: [
      { id: 1, source: "client", owner_id: "me" },
      { id: 2, source: "client", owner_id: "other" },
      { id: 3, source: "consultant", owner_id: "me" },
    ],
    consultant_stock_requests: [
      { id: 4, owner_id: "me", status: "pending" },
      { id: 5, requester_id: "me", status: "accepted" },
      { id: 6, requester_id: "me", status: "pending" },
    ],
    lead_team_memberships: [{ user_id: 7, status: "pending", deletion_requested_at: null, updated_at: "2026-01-02" }],
  };
  return { from(table) {
    if (!admin) assert.notEqual(table, "lead_team_memberships");
    let data = tables[table].map(row => ({ created_at: "2026-01-01", ...row }));
    return {
      select() { return this; }, order() { return this; },
      eq(k,v) { return this.in(k,[v]); }, is(k,v) { return this.eq(k,v); },
      in(k,v) { data = data.filter(row => v.includes(row[k])); return this; },
      neq(k,v) { data = data.filter(row => row[k] !== v); return this; },
      limit(n) { return { data: data.slice(0,n) }; },
    };
  }};
}

test("consultant receives only incoming orders, stock requests and replies", async () => {
  const feed = await notificationFeed(database(), "me", false);
  assert.deepEqual(feed.items.map(item => item.id), ["order:1", "stock:4:pending", "stock:5:accepted"]);
});

test("admin sees pending signups in chronological feed", async () => {
  const feed = await notificationFeed(database(true), "me", true);
  assert.equal(feed.items[0].href, "/admin/consultants");
});
