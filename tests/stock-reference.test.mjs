import test from "node:test";
import assert from "node:assert/strict";
import { readSheet } from "read-excel-file/node";
import { workbookExcel } from "../lib/crm/finance-exports.js";
import { stockExcel, readStockExcel } from "../lib/consultant/stock-excel.mjs";

const parse = (...rows) => readStockExcel(workbookExcel([["Stock", rows]]));
const headers = ["Référence", "Quantité"];

test("two-column template and text codes", async () => {
  assert.deepEqual(await readSheet(Buffer.from(stockExcel("template")), 1), [headers]);
  assert.deepEqual(await parse(headers, ["008", 0]), [{ source_row: 2, reference: "008", quantity: 0 }]);
});

test("ignore legacy name and sharing fields", async () => {
  assert.deepEqual(await readStockExcel(stockExcel("mine", [
    { reference: "ABC", product_name: "Ancien", quantity: 3, shared: true },
  ])), [{ source_row: 2, reference: "ABC", quantity: 3 }]);
});

test("keep row numbers for invalid cells and duplicates, reject invalid files", async () => {
  await assert.rejects(parse(["Produit", "Quantité"], ["Savon", 2]), { code: "excel-headers" });
  assert.deepEqual(await parse(headers, ["", 2], ["A", 1.5], ["008", 1], ["008", 2]), [
    { source_row: 2, reference: null, quantity: 2 },
    { source_row: 3, reference: "A", quantity: null },
    { source_row: 4, reference: "008", quantity: 1 },
    { source_row: 5, reference: "008", quantity: 2 },
  ]);
  await assert.rejects(readStockExcel(stockExcel("template"), true), { code: "excel-file" });
});

import { resolveStockOwners } from "../app/consultant/stock-equipe/queries.mjs";

test("team export resolves each owner's name without changing totals", async () => {
  const db = { from: () => ({ select: () => ({ in: (_, ids) => {
    assert.deepEqual(ids, ["b", "c"]);
    return { data: [{ owner_id: "c", name: "private@example.org" }, { owner_id: "b", name: " Léa " }] };
  } }) }) };
  const rows = await resolveStockOwners(db, ["Alice", "Consultant TESAMI", null].map((owner_name, i) => ({
    owner_id: "abc"[i], owner_name, reference: "008", product_name: "Savon", quantity: i + 1,
  })));
  const file = Buffer.from(stockExcel("team", rows));
  assert.deepEqual((await readSheet(file, 1))[1], ["Savon", "008", 6, 3, "Alice, Léa, Nom non renseigné"]);
  assert.deepEqual((await readSheet(file, 2)).slice(1).map(row => row[3]), ["Alice", "Léa", "Nom non renseigné"]);
});

test("template distinguishes formats without importing catalogue rows", async () => {
  const file = Buffer.from(stockExcel("template", [
    { reference: "001A", title: "Olfazeta n°001", format: "70 ml" },
    { reference: "301A", title: "Olfazeta n°001", format: "30 ml" },
  ]));
  assert.deepEqual((await readSheet(file, 3)).slice(1), [
    ["001A", "Olfazeta n°001", "70 ml"], ["301A", "Olfazeta n°001", "30 ml"],
  ]);
  await assert.rejects(readStockExcel(file), { code: "excel-empty" });
});
