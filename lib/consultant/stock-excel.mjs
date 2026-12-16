import { strFromU8, unzipSync, zipSync } from "fflate";
import { readSheet } from "read-excel-file/node";
import { Parser } from "saxen";
import { workbookExcel } from "../crm/finance-exports.js";

export const maxStockExcelBytes = 2 * 1024 * 1024;
const maxImportRows = 2000;
const headers = ["Produit", "Référence", "Quantité", "Partagé"];
const columns = new Map([
  ["produit", "product"], ["nom", "product"], ["nomduproduit", "product"],
  ["reference", "reference"], ["ref", "reference"], ["sku", "reference"],
  ["quantite", "quantity"], ["quantitedisponible", "quantity"], ["stock", "quantity"], ["qte", "quantity"],
  ["partage", "shared"], ["partager", "shared"],
]);

export class StockExcelError extends Error {
  constructor(code, line) {
    super(code);
    this.code = code;
    this.line = line;
  }
}

const empty = value => value == null || (typeof value === "string" && !value.trim());
const labelKey = value => typeof value === "string"
  ? value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "")
  : String(value);
const productKey = (product, reference) => reference?.trim()
  ? "ref:" + reference.trim().toLowerCase() : "name:" + product.trim().toLowerCase();

function stockArchive(bytes) {
  if (bytes.length < 22) throw new StockExcelError("excel-file");
  let expandedSize = 0;
  let fileCount = 0;
  const files = unzipSync(bytes, { filter(file) {
    expandedSize += Math.max(file.originalSize, file.compression === 0 ? file.size : 0);
    if (++fileCount > 256 || expandedSize > 24 * 1024 * 1024) throw new StockExcelError("excel-size");
    return true;
  } });

  // Bound the worksheet grid before the Excel reader fills empty rows and cells.
  for (const [name, content] of Object.entries(files)) {
    if (!/\.xml$/i.test(name)) continue;
    const parser = new Parser();
    let inSheet = false;
    let rows = 0;
    let cells = 0;
    parser.on("openTag", (tag, getAttrs) => {
      const localName = tag.split(":").at(-1);
      if (localName === "sheetData") inSheet = true;
      if (!inSheet) return;
      if (localName === "row") {
        cells = 0;
        const number = getAttrs().r;
        if (++rows > 5000 || (number && (!/^\d{1,4}$/.test(number) || Number(number) > 5000))) {
          throw new StockExcelError("excel-size");
        }
      }
      if (localName === "c") {
        const address = getAttrs().r;
        if (++cells > 52 || (address && !/^(?:[A-Z]|A[A-Z])[1-9]\d{0,3}$/.test(address)) ||
            (address && Number(address.replace(/^[A-Z]+/, "")) > 5000)) {
          throw new StockExcelError("excel-size");
        }
      }
    });
    parser.on("closeTag", tag => { if (tag.split(":").at(-1) === "sheetData") inSheet = false; });
    parser.on("error", () => { throw new StockExcelError("excel-file"); });
    parser.parse(strFromU8(content));
  }

  // Read the same entries that were checked, using consistent ZIP headers.
  return Buffer.from(zipSync(files, { level: 0 }));
}

export async function readStockExcel(bytes) {
  if (bytes.length > maxStockExcelBytes) throw new StockExcelError("excel-size");
  const sheet = await readSheet(stockArchive(bytes), 1);
  const headerIndex = sheet.findIndex(row => row.some(value => !empty(value)));
  if (headerIndex === -1) throw new StockExcelError("excel-empty");
  const indexes = {};
  sheet[headerIndex].forEach((label, index) => {
    const column = columns.get(labelKey(label));
    if (!column) return;
    if (Object.hasOwn(indexes, column)) throw new StockExcelError("excel-headers", headerIndex + 1);
    indexes[column] = index;
  });
  if (indexes.product == null || indexes.quantity == null) throw new StockExcelError("excel-headers", headerIndex + 1);

  const entries = [];
  const keys = new Set();
  for (let index = headerIndex + 1; index < sheet.length; index++) {
    const row = sheet[index];
    const line = index + 1;
    if (Object.values(indexes).every(column => empty(row[column]))) continue;
    if (entries.length === maxImportRows) throw new StockExcelError("excel-size");

    const rawProduct = row[indexes.product];
    const rawReference = row[indexes.reference];
    const rawQuantity = row[indexes.quantity];
    const rawShared = row[indexes.shared];
    const product = typeof rawProduct === "string" ? rawProduct.trim() : "";
    const reference = empty(rawReference) ? "" : typeof rawReference === "string" ? rawReference.trim()
      : Number.isSafeInteger(rawReference) ? String(rawReference) : null;
    const quantity = typeof rawQuantity === "string" && /^\d+$/.test(rawQuantity.trim())
      ? Number(rawQuantity) : rawQuantity;
    let shared = null;
    if (!empty(rawShared)) {
      const value = String(rawShared).trim().toLowerCase();
      if (["oui", "vrai", "true", "1"].includes(value)) shared = true;
      else if (["non", "faux", "false", "0"].includes(value)) shared = false;
      else throw new StockExcelError("excel-row", line);
    }
    if (!product || product.length > 120 || reference === null || reference.length > 80 ||
        product.includes("\0") || reference.includes("\0") ||
        !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 9999999) {
      throw new StockExcelError("excel-row", line);
    }

    const key = productKey(product, reference);
    if (keys.has(key)) throw new StockExcelError("excel-duplicate", line);
    keys.add(key);
    entries.push({ source_row: line, product_name: product, reference, quantity, shared });
  }
  if (!entries.length) throw new StockExcelError("excel-empty");
  return entries;
}

export function stockExcel(kind, rows = []) {
  if (kind === "template") {
    return workbookExcel([
      ["Mon stock", [headers], { textColumns: [2], columnWidths: [40, 20, 14, 14] }],
      ["Mode d’emploi", [
        ["Champ", "Obligatoire", "Consigne", "Exemple"],
        ["Produit", "Oui", "Indique le nom du produit (120 caractères maximum).", "Crème pour les mains"],
        ["Référence", "Non", "Indique le code du produit (80 caractères maximum). Les zéros au début sont conservés.", "008"],
        ["Quantité", "Oui", "Saisis un nombre entier à partir de 0. Indique 0 si le produit est épuisé.", 4],
        ["Partagé", "Non", "Saisis Oui pour partager le produit avec l’équipe ou Non pour le garder privé.", "Non"],
        [],
        ["Remplis l’onglet Mon stock à partir de la ligne 2, en gardant les en-têtes."],
        ["Saisis une ligne par produit. Pour une référence existante, la quantité saisie remplace la quantité enregistrée."],
        ["Sans référence, l’import utilise le nom pour retrouver un produit sans référence dans ton stock."],
        ["Si Partagé est vide, un nouveau produit reste privé et un produit existant conserve son réglage."],
      ], { columnWidths: [18, 15, 94, 24] }],
    ]);
  }
  if (kind === "mine") {
    return workbookExcel([["Mon stock", [headers, ...rows.map(row => [
      row.product_name, row.reference, row.quantity, row.shared ? "Oui" : "Non",
    ])], { textColumns: [2] }]]);
  }

  const totals = new Map();
  const consultants = new Set();
  let quantity = 0;
  for (const row of rows) {
    const key = productKey(row.product_name, row.reference);
    if (!totals.has(key)) totals.set(key, { row, quantity: 0, owners: new Set() });
    const total = totals.get(key);
    total.quantity += row.quantity;
    total.owners.add(row.owner_id);
    quantity += row.quantity;
    consultants.add(row.owner_id);
  }
  return workbookExcel([
    ["Stock total", [
      ["Produit", "Référence", "Quantité totale", "Consultants"],
      ...Array.from(totals.values(), ({ row, quantity, owners }) => [row.product_name, row.reference, quantity, owners.size]),
      ["Total général", null, quantity, consultants.size],
    ]],
    ["Détail par consultant", [
      ["Produit", "Référence", "Quantité disponible", "Consultant"],
      ...rows.map(row => [row.product_name, row.reference, row.quantity, row.owner_name]),
    ]],
  ]);
}
