import { afterDays, isDate, parisDate } from "./dates.mjs";
import { discountCents } from "./order-pricing.mjs";

export const productPeriods = {
  today: "Aujourd’hui", week: "Cette semaine", month: "Ce mois-ci", previous: "Mois précédent",
  quarter: "Ce trimestre", year: "Cette année", all: "Depuis le début", custom: "Période personnalisée",
};

export function productPeriod(params, today = parisDate()) {
  const period = typeof params.period === "string" && Object.hasOwn(productPeriods, params.period) ? params.period : "all";
  const first = today.slice(0, 7) + "-01";
  const month = Number(today.slice(5, 7));
  const weekday = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  const previousEnd = afterDays(first, -1);
  const quarter = today.slice(0, 4) + "-" + String(3 * Math.floor((month - 1) / 3) + 1).padStart(2, "0") + "-01";
  const custom = isDate(params.from) && isDate(params.to) && params.from <= params.to;
  const start = { today, week: afterDays(today, -weekday), month: first, previous: previousEnd.slice(0, 7) + "-01",
    quarter, year: today.slice(0, 4) + "-01", all: "", custom: custom ? params.from : "" }[period];
  const end = period === "previous" ? previousEnd : period === "custom" && custom ? params.to : today;
  return { period, start, end, invalid: period === "custom" && !custom };
}

// Largest remainders preserve the recorded total to the cent. Ties follow the saved line order.
export function allocateCents(total, weights) {
  const base = weights.reduce((sum, weight) => sum + weight, 0);
  if (!base || total <= 0) return weights.map(() => 0);
  const portions = weights.map((weight, index) => {
    const numerator = BigInt(total) * BigInt(weight);
    const denominator = BigInt(base);
    return { index, cents: Number(numerator / denominator), remainder: numerator % denominator };
  });
  const leftovers = total - portions.reduce((sum, row) => sum + row.cents, 0);
  portions.slice().sort((a, b) => a.remainder === b.remainder ? a.index - b.index :
    a.remainder > b.remainder ? -1 : 1).slice(0, leftovers).forEach(row => row.cents++);
  return portions.map(row => row.cents);
}

export function productKey(item) {
  const format = (item.format ?? "").replace(/\s+/g, "").toLowerCase();
  const reference = item.reference?.trim().toUpperCase();
  return JSON.stringify(reference ? ["reference", reference, format] :
    item.id ? ["variant", String(item.id), format] : ["name", item.title.trim().toLowerCase(), format]);
}

function linesForOrder(order, metadata) {
  const items = (order.items ?? []).filter(item =>
    item?.title && Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
    Number.isSafeInteger(item.unit_cents) && item.unit_cents >= 0);
  const individual = items.map(item => {
    const gross = item.unit_cents * item.quantity;
    return { gross, net: gross - discountCents(gross, item.discount) };
  });
  const subtotal = individual.reduce((sum, line) => sum + line.net, 0);
  const recorded = order.total_cents ?? subtotal - (order.order_discount?.applied_cents ?? 0);
  const global = allocateCents(Math.max(0, subtotal - recorded), individual.map(line => line.net));
  const afterDiscount = individual.map((line, index) => line.net - global[index]);
  const refund = Math.max(0, Math.min(recorded, order.product_refund_cents ?? 0));
  const refunds = allocateCents(refund, afterDiscount);
  const full = recorded > 0 && refund === recorded;
  const rows = items.flatMap((item, index) => {
    const gift = individual[index].net === 0;

    const key = productKey(item);
    const extra = metadata.get(key);
    return [{ key, title: item.title, format: item.format ?? "", reference: item.reference ?? "",
      category: item.category || extra?.category || (/\bparfum/i.test(item.title) ? "parfums" : ""),
      brand: item.brand || extra?.brand || (item.chogan_code ? "Chogan" : ""),
      photo: item.photo || extra?.photo || "", quantity: item.quantity, sold: gift || full ? 0 : item.quantity,
      gifted: gift ? item.quantity : 0, gross: individual[index].gross,
      discount: individual[index].gross - afterDiscount[index], refund: refunds[index],
      net: afterDiscount[index] - refunds[index], unit: item.unit_cents, line: index, returned: full && !gift }];
  });
  if (order.gift_product && order.gift_quantity > 0) {
    const item = { title: order.gift_product };
    const matches = rows.filter(row => row.title === item.title);
    const match = matches.length === 1 ? matches[0] : null;
    rows.push({ key: match?.key ?? productKey(item), ...item, format: match?.format ?? "", reference: match?.reference ?? "",
      category: match?.category ?? "", brand: match?.brand ?? "", photo: match?.photo ?? "",
      quantity: order.gift_quantity, sold: 0, gifted: order.gift_quantity,
      gross: 0, discount: 0, refund: 0, net: 0, unit: 0, line: items.length });
  }
  return rows;
}

const searchable = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function productReport(orders, filters = {}, metadata = new Map()) {
  const products = new Map();
  const categories = new Set();
  const brands = new Set();
  const seen = new Set();
  const totals = { orders: 0, paidUnprocessed: 0, sold: 0, gifted: 0, gross: 0, discount: 0, refund: 0, net: 0, last: "" };
  const query = searchable(filters.q);
  for (const order of orders) {
    if (seen.has(order.id) || order.status === "cancelled" || order.payment_status !== "paid") continue;
    seen.add(order.id);
    if (!["confirmed", "completed"].includes(order.status)) {
      totals.paidUnprocessed++;
      continue;
    }
    const rows = linesForOrder(order, metadata).filter(row => !filters.purchased || !row.returned);
    let matched = false;
    for (const row of rows) {
      if (row.category) categories.add(row.category);
      if (row.brand) brands.add(row.brand);
      if ((filters.category && row.category !== filters.category) || (filters.brand && row.brand !== filters.brand) ||
          (query && !searchable([row.title, row.reference, row.format].join(" ")).includes(query))) continue;
      matched = true;
      if (!products.has(row.key)) products.set(row.key, { ...row, sold: 0, gifted: 0, gross: 0,
        discount: 0, refund: 0, net: 0, customers: new Set(), first: order.order_date, last: order.order_date, purchases: [] });
      const product = products.get(row.key);
      for (const field of ["sold", "gifted", "gross", "discount", "refund", "net"]) {
        product[field] += row[field];
        totals[field] += row[field];
      }
      if (order.client_id) product.customers.add(order.client_id);
      if (order.order_date < product.first) product.first = order.order_date;
      if (order.order_date > product.last) product.last = order.order_date;
      product.purchases.push({ ...row, orderId: order.id, number: order.order_number, date: order.order_date,
        clientId: order.client_id, customer: order.crm_clients?.name ?? order.buyer?.name });
    }
    const unfiltered = !query && !filters.category && !filters.brand;
    const fullRefund = order.total_cents > 0 && order.product_refund_cents === order.total_cents;
    if ((matched || (unfiltered && rows.length === 0)) && !fullRefund) {
      totals.orders++;
      if (order.order_date > totals.last) totals.last = order.order_date;
      if (!(order.items ?? []).length && unfiltered) {
        totals.unitemized = (totals.unitemized ?? 0) + Math.max(0, (order.total_cents ?? 0) - (order.product_refund_cents ?? 0));
      }
    }
  }
  const rows = [...products.values()].sort((a, b) => b.sold - a.sold || a.title.localeCompare(b.title, "fr"));
  const sold = rows.filter(product => product.sold > 0);
  return { rows, totals, categories: [...categories].sort(), brands: [...brands].sort(),
    references: sold.length, bestSeller: sold[0], bestRevenue: sold.reduce((best, row) => !best || row.net > best.net ? row : best, null) };
}
