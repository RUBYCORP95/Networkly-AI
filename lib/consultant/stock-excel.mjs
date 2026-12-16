import { strFromU8, unzipSync, zipSync } from "fflate";
import { readSheet } from "read-excel-file/node";
import { Parser } from "saxen";
import { workbookExcel } from "../crm/finance-exports.js";

export const maxStockExcelBytes = 2 * 1024 * 1024;
const maxImportRows = 2000;
const headers = ["Produit", "Référence", "Quantité", "Partagé"];
const columns = new Map([
  ["reference", "reference"], ["ref", "reference"], ["sku", "reference"],
  ["quantite", "quantity"], ["quantitedisponible", "quantity"], ["stock", "quantity"], ["qte", "quantity"],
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

function stockArchive(bytes, numbers) {
  if (bytes.length < 22) throw new StockExcelError("excel-file");
  let expandedSize = 0;
  let fileCount = 0;
  const files = unzipSync(bytes, { filter(file) {
    expandedSize += Math.max(file.originalSize, file.compression === 0 ? file.size : 0);
    if (++fileCount > 256 || expandedSize > 24 * 1024 * 1024) throw new StockExcelError("excel-size");
    return true;
  } });

  if (numbers && !files["Index/Document.iwa"]) throw new StockExcelError("excel-file");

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

async function readNumbers(archive) {
  const { read, utils } = await import("@e965/xlsx");
  const book = read(archive, { type: "buffer", cellFormula: false, cellHTML: false });
  const table = book.Sheets[book.SheetNames[0]];
  if (!table?.["!ref"]) throw new StockExcelError("excel-empty");
  const range = utils.decode_range(table["!ref"]);
  if (range.e.r >= 5000 || range.e.c >= 52) throw new StockExcelError("excel-size");
  return utils.sheet_to_json(table, { header: 1, raw: true, blankrows: true, range: 0 });
}

export async function readStockExcel(bytes, numbers = false) {
  if (bytes.length > maxStockExcelBytes) throw new StockExcelError("excel-size");
  const archive = stockArchive(bytes, numbers);
  const sheet = numbers ? await readNumbers(archive) : await readSheet(archive, 1);
  const headerIndex = sheet.findIndex(row => row.some(value => !empty(value)));
  if (headerIndex === -1) throw new StockExcelError("excel-empty");
  const indexes = {};
  sheet[headerIndex].forEach((label, index) => {
    const column = columns.get(labelKey(label));
    if (!column) return;
    if (Object.hasOwn(indexes, column)) throw new StockExcelError("excel-headers", headerIndex + 1);
    indexes[column] = index;
  });
  if (indexes.reference == null || indexes.quantity == null) throw new StockExcelError("excel-headers", headerIndex + 1);

  const entries = [];
  for (let index = headerIndex + 1; index < sheet.length; index++) {
    const row = sheet[index];
    const line = index + 1;
    if (row.every(empty)) continue;
    if (entries.length === maxImportRows) throw new StockExcelError("excel-size");

    const rawReference = row[indexes.reference];
    const rawQuantity = row[indexes.quantity];
    const reference = empty(rawReference) ? "" : typeof rawReference === "string" ? rawReference.trim()
      : Number.isSafeInteger(rawReference) ? String(rawReference) : null;
    const quantity = typeof rawQuantity === "string" && /^\d+$/.test(rawQuantity.trim())
      ? Number(rawQuantity) : rawQuantity;
    // Null marks a bad cell for the per-line report. Never turn a blank quantity into zero.
    entries.push({
      source_row: line,
      reference: reference && reference.length <= 80 && !reference.includes("\0") ? reference : null,
      quantity: Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= 9999999 ? quantity : null,
    });
  }
  if (!entries.length) throw new StockExcelError("excel-empty");
  return entries;
}

export function stockExcel(kind, rows = []) {
  if (kind === "template") {
    return workbookExcel([
      ["Mon stock", [["Référence", "Quantité"]], { textColumns: [1], columnWidths: [25, 16] }],
      ["Mode d’emploi", [
        ["Champ", "Obligatoire", "Consigne", "Exemple"],
        ["Référence", "Oui", "Copie le code exact de l’onglet Catalogue en vérifiant le format du produit.", "001A"],
        ["Quantité", "Oui", "Saisis un nombre entier à partir de 0. Indique 0 si le produit est épuisé.", 4],
        [],
        ["Remplis l’onglet Mon stock à partir de la ligne 2, en gardant les en-têtes."],
        ["Saisis une ligne par produit. Pour une référence existante, la quantité saisie remplace la quantité enregistrée."],
        ["Le nom est récupéré dans le catalogue. Les lignes en erreur sont ignorées et signalées après l’import."],
        ["Codes courts Olfazeta : 001 pour le grand format, 301 pour le 30 ml et T001 pour le testeur."],
        ["Ne saisis pas le code court et la référence complète du même produit. Seule la première ligne valide compte."],
        ["Un nouveau produit reste privé et un produit existant conserve son réglage."],
      ], { columnWidths: [18, 15, 94, 24] }],
      ["Catalogue", [
        ["Référence", "Produit", "Format"],
        ...rows.filter(row => row.reference?.trim() && row.title?.trim() && row.title.trim().length <= 120)
          .map(row => [row.reference.trim(), row.title, row.format]),
      ], { textColumns: [1], columnWidths: [24, 80, 24] }],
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
    if (!totals.has(key)) totals.set(key, { row, quantity: 0, owners: new Map() });
    const total = totals.get(key);
    total.quantity += row.quantity;
    total.owners.set(row.owner_id, row.owner_name);
    quantity += row.quantity;
    consultants.add(row.owner_id);
  }
  return workbookExcel([
    ["Stock total", [
      ["Produit", "Référence", "Quantité totale", "Consultants", "Noms des consultants"],
      ...Array.from(totals.values(), ({ row, quantity, owners }) => [row.product_name, row.reference, quantity, owners.size, [...owners.values()].join(", ")]),
      ["Total général", null, quantity, consultants.size, null],
    ]],
    ["Détail par consultant", [
      ["Produit", "Référence", "Quantité disponible", "Consultant"],
      ...rows.map(row => [row.product_name, row.reference, row.quantity, row.owner_name]),
    ]],
  ]);
}

