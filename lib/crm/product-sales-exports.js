import { PDFDocument, StandardFonts } from "pdf-lib";
import { workbookExcel } from "./finance-exports.js";
import { productPeriods } from "./product-sales.mjs";
import { formatEuros } from "./money.mjs";
import { categories } from "../public-catalogue/model.mjs";

const euro = cents => cents / 100;
const title = product => product ? [product.title, product.format].filter(Boolean).join(" · ") : "—";
const category = key => Object.hasOwn(categories, key) ? categories[key] : key;

function exportSummary({ period, totals, filters, references, bestSeller, bestRevenue }) {
  return [
    ["Période", productPeriods[period.period], period.start ? period.start + " / " + period.end : "Jusqu’au " + period.end],
    ["Recherche", filters.q || "Toutes les références"], ["Marque", filters.brand || "Toutes"],
    ["Catégorie", filters.category ? category(filters.category) : "Toutes"],
    ["Commandes", totals.orders], ["Commandes payées en attente de traitement", totals.paidUnprocessed],
    ["Produits vendus", totals.sold], ["Références vendues", references], ["Produits offerts", totals.gifted],
    ["Produit le plus vendu", title(bestSeller)], ["Meilleur chiffre d’affaires net", title(bestRevenue)],
    ["Produits par commande", totals.orders ? Math.round(100 * totals.sold / totals.orders) / 100 : 0],
    ["CA brut (EUR)", euro(totals.gross)], ["Remises (EUR)", euro(totals.discount)],
    ["Remboursements (EUR)", euro(totals.refund)], ["CA net (EUR)", euro(totals.net)],
  ];
}

export function productExcel(report) {
  return workbookExcel([
    ["Synthèse", exportSummary(report)],
    ["Produits vendus", [
      ["Produit", "Référence", "Marque", "Catégorie", "Vendue", "Offerte", "Clients",
        "CA brut (EUR)", "Remises (EUR)", "Remboursements (EUR)", "CA net (EUR)", "Dernière vente"],
      ...report.rows.map(row => [title(row), row.reference, row.brand, category(row.category), row.sold, row.gifted,
        row.customers.size, euro(row.gross), euro(row.discount), euro(row.refund), euro(row.net), row.last]),
    ]],
  ]);
}

export async function productPdf(report) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("TESAMI · Produits vendus");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page, y;
  function startPage() {
    page = pdf.addPage([595.28, 841.89]);
    page.drawText("TESAMI · Produits vendus", { x: 42, y: 792, font: bold, size: 20 });
    y = 762;
  }
  function line(text, font = regular) {
    const safe = Array.from(text.replace(/\s/gu, " "), char => {
      try { font.encodeText(char); return char; } catch { return "?"; }
    }).join("");
    const lines = [];
    let current = "";
    for (const char of safe) {
      if (font.widthOfTextAtSize(current + char, 10) > 510) {
        lines.push(current);
        current = "";
      }
      current += char;
    }
    lines.push(current);
    for (const part of lines) {
      if (y < 44) startPage();
      page.drawText(part, { x: 42, y, font, size: 10 });
      y -= 15;
    }
  }
  startPage();
  for (const [label, value, range] of exportSummary(report)) {
    const display = label.endsWith("(EUR)") ? formatEuros(Math.round(value * 100)) : value;
    line([label, display, range].filter(entry => entry != null).join(" · "));
  }
  for (const row of report.rows) {
    y -= 8;
    if (y < 85) startPage();
    line([title(row), row.reference, row.brand, category(row.category)].filter(Boolean).join(" · "), bold);
    line(`${row.sold} vendue(s) · ${row.gifted} offerte(s) · ${row.customers.size} client(s) · ${row.last}`);
    line(`Brut ${formatEuros(row.gross)} · Remises ${formatEuros(row.discount)} · Remboursements ${formatEuros(row.refund)} · Net ${formatEuros(row.net)}`);
  }
  return pdf.save();
}
