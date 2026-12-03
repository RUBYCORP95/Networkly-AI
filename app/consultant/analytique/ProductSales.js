import Link from "next/link";
import { formatDate } from "../../../lib/crm/dates.mjs";
import { formatEuros } from "../../../lib/crm/money.mjs";
import { receiptNumber } from "../../../lib/crm/order-receipt.mjs";
import { productPeriods } from "../../../lib/crm/product-sales.mjs";
import { loadProductSales } from "../../../lib/crm/product-sales-data";
import { categories } from "../../../lib/public-catalogue/model.mjs";
import styles from "./finance.module.css";
import table from "./products.module.css";

const productName = row => row ? [row.title, row.format].filter(Boolean).join(" · ") : "—";
const categoryName = key => Object.hasOwn(categories, key) ? categories[key] : key || "Non renseignée";
const clientUrl = id => "/consultant/clients?client=" + encodeURIComponent(id);

function Filters({ report, clientId, sort }) {
  const { period, filters } = report;
  return <form className={table.filters}>
    <input type="hidden" name="view" value="products" />
    {clientId && <input type="hidden" name="client" value={clientId} />}
    <label>Période<select name="period" defaultValue={period.period}>
      {Object.entries(productPeriods).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    <label>Du<input name="from" type="date" defaultValue={period.period === "custom" ? period.start : ""} /></label>
    <label>Au<input name="to" type="date" defaultValue={period.period === "custom" && !period.invalid ? period.end : ""} /></label>
    <label>{clientId ? "Nom ou référence" : "Référence ou nom du produit"}
      <input name="q" type="search" defaultValue={filters.q} maxLength={180} />
    </label>
    <label>Catégorie<select name="category" defaultValue={filters.category}>
      <option value="">Toutes</option>
      {[...new Set([...report.categories, filters.category].filter(Boolean))].map(key => <option value={key} key={key}>{categoryName(key)}</option>)}
    </select></label>
    <label>Marque<select name="brand" defaultValue={filters.brand}>
      <option value="">Toutes</option>
      {[...new Set([...report.brands, filters.brand].filter(Boolean))].map(brand => <option key={brand}>{brand}</option>)}
    </select></label>
    <label>Classer par<select name="sort" defaultValue={sort}>
      <option value="quantity">Quantité</option><option value="recent">Plus récent</option><option value="revenue">Montant net</option>
    </select></label>
    <button>Appliquer les filtres</button>
  </form>;
}

function Summary({ report, client }) {
  const { totals: t, bestSeller, bestRevenue, references } = report;
  const number = value => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
  const spend = t.net + (t.unitemized ?? 0);
  const data = client ? [
    ["Commandes", t.orders], ["Produits achetés", t.sold], ["Montant dépensé", formatEuros(spend)],
    ["Dernier achat", t.last ? formatDate(t.last) : "—"], ["Panier moyen", t.orders ? formatEuros(Math.round(spend / t.orders)) : "—"],
    ["Produit le plus acheté", productName(bestSeller)],
  ] : [
    ["Produits vendus", t.sold], ["Références vendues", references], ["Chiffre d’affaires net", formatEuros(t.net)],
    ["Produits offerts", t.gifted], ["Produit le plus vendu", productName(bestSeller)],
    ["Meilleur chiffre d’affaires", productName(bestRevenue)], ["Produits par commande", t.orders ? number(t.sold / t.orders) : "—"],
  ];
  return <dl className={styles.metrics}>{data.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Bars({ title, data, money }) {
  const maximum = data.reduce((max, [, amount]) => Math.max(max, amount), 1);
  return <section className={styles.panel}>
    <h3>{title}</h3>
    {data.length ? <ul className={table.bars}>{data.map(([label, amount], index) => <li key={index}>
      <span>{label}</span><strong>{money ? formatEuros(amount) : amount}</strong>
      <span className={table.track} aria-hidden="true"><span style={{ width: (100 * amount / maximum) + "%" }} /></span>
    </li>)}</ul> : <p>Aucune donnée sur cette période.</p>}
  </section>;
}

function Charts({ rows, focus }) {
  const group = (list, key, value) => {
    const groups = new Map();
    for (const row of list) {
      const label = key(row);
      groups.set(label, (groups.get(label) ?? 0) + value(row));
    }
    return [...groups];
  };
  const ranking = field => rows.filter(row => row[field] > 0).sort((a, b) => b[field] - a[field])
    .slice(0, 10).map(row => [productName(row), row[field]]);
  const months = (list, field) => group(list.flatMap(row => row.purchases), row => row.date.slice(0, 7), row => row[field])
    .sort(([a], [b]) => a.localeCompare(b));
  const top = focus ?? rows.reduce((best, row) => !best || row.net > best.net ? row : best, null);
  const sold = rows.filter(row => row.sold > 0);
  return <div className={styles.charts}>
    <Bars title="Top 10 des produits les plus vendus" data={ranking("sold")} />
    <Bars title="Top 10 par chiffre d’affaires net" data={ranking("net")} money />
    <Bars title="Évolution mensuelle des quantités vendues" data={months(rows, "sold")} />
    <Bars title={top ? "Chiffre d’affaires par mois · " + productName(top) : "Chiffre d’affaires par produit"} data={top ? months([top], "net") : []} money />
    <Bars title="Ventes par catégorie" data={group(sold, row => categoryName(row.category), row => row.sold)} />
    <Bars title="Ventes par marque" data={group(sold, row => row.brand || "Non renseignée", row => row.sold)} />
  </div>;
}

function Details({ product, client }) {
  const purchases = product.purchases.toSorted((a, b) => b.date.localeCompare(a.date));
  const customers = new Map();
  for (const row of purchases) {
    if (!customers.has(row.clientId)) customers.set(row.clientId, { name: row.customer, sold: 0, gifted: 0, net: 0, orders: new Set(), dates: new Set() });
    const data = customers.get(row.clientId);
    data.sold += row.sold;
    data.gifted += row.gifted;
    data.net += row.net;
    data.orders.add(row.orderId);
    data.dates.add(row.date);
  }
  return <section className={styles.panel} id="details-produit">
    <h3>{productName(product)}</h3>
    <div className={styles.chartScroll} tabIndex={0} role="region" aria-label="Détail des achats">
      {client ? <table>
        <thead><tr>{["Date", "Quantité", "Prix unitaire", "Remises", "Remboursement", "Net", "Bon de commande"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{purchases.map(row => <tr key={row.orderId + "-" + row.line}>
          <td>{formatDate(row.date)}</td><td>{row.quantity}{row.gifted > 0 && " (offert)"}</td><td>{formatEuros(row.unit)}</td>
          <td>{formatEuros(row.discount)}</td><td>{formatEuros(row.refund)}</td><td>{formatEuros(row.net)}</td>
          <td><Link href={clientUrl(row.clientId) + "&view=history#" + row.orderId}>
            {receiptNumber({ id: row.orderId, order_number: row.number })}
          </Link></td>
        </tr>)}</tbody>
      </table> : <table>
        <thead><tr>{["Client", "Quantité", "Cadeaux", "Dates d’achat", "Chiffre d’affaires net", "Commandes"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{[...customers].map(([id, row]) => <tr key={id ?? "unknown"}>
          <td>{id ? <Link href={clientUrl(id)}>{row.name || "Fiche client"}</Link> : row.name || "—"}</td>
          <td>{row.sold}</td><td>{row.gifted}</td><td>{[...row.dates].map(formatDate).join(", ")}</td>
          <td>{formatEuros(row.net)}</td><td>{row.orders.size}</td>
        </tr>)}</tbody>
      </table>}
    </div>
  </section>;
}

export default async function ProductSales({ db, owner, params, clientId }) {
  let report;
  try { report = await loadProductSales(db, owner, params, clientId); }
  catch (error) {
    console.error("Product sales:", error.message);
    return <p role="alert">Les achats et ventes de produits sont temporairement indisponibles. Réessaie dans un instant.</p>;
  }
  const sort = ["recent", "revenue"].includes(params.sort) ? params.sort : "quantity";
  const { rows, totals, period, filters } = report;
  const query = new URLSearchParams({ view: "products", period: period.period, sort, ...filters });
  if (clientId) query.set("client", clientId);
  if (period.period === "custom") {
    query.set("from", period.start);
    query.set("to", period.invalid ? "" : period.end);
  }
  const sorted = rows.toSorted((a, b) => sort === "recent" ? b.last.localeCompare(a.last) : sort === "revenue" ? b.net - a.net : b.sold - a.sold);
  const pages = Math.max(1, Math.ceil(sorted.length / 25));
  const page = Math.max(1, Math.min(pages, Number.parseInt(params.page, 10) || 1));
  const focus = rows.find(row => row.key === params.product);
  const link = (overrides, hash = "") => "?" + new URLSearchParams({ ...Object.fromEntries(query), ...overrides }) + hash;
  const header = clientId ? ["Produit", "Référence", "Catégorie", "Quantité", "Premier achat", "Dernier achat", "Montant total", "Cadeaux", "Détails"] :
    ["Produit", "Référence", "Marque", "Catégorie", "Quantité vendue", "Quantité offerte", "Clients", "CA brut", "Remises", "Remboursements", "CA net", "Dernière vente"];
  return <section className={table.report}>
    <h2>{clientId ? "Produits achetés" : "Produits vendus"}</h2>
    <Filters report={report} clientId={clientId} sort={sort} />
    {period.invalid ? <p role="alert">Indique une date de début et une date de fin dans l’ordre chronologique.</p> : <>
      <Summary report={report} client={Boolean(clientId)} />
      {totals.paidUnprocessed > 0 && <p className={styles.info}>{totals.paidUnprocessed} commande(s) payée(s) en attente de traitement pour cette période.</p>}
      {clientId && totals.unitemized > 0 && <p>Le montant dépensé inclut {formatEuros(totals.unitemized)} de commandes sans détail produit.</p>}
      {!clientId && <nav className={styles.exports} aria-label="Exporter les produits vendus">
        {["xlsx", "pdf"].map(format => <a key={format} download href={"/api/consultant/produits-vendus?" + query + "&format=" + format}>{format === "xlsx" ? "Excel" : "PDF"}</a>)}
      </nav>}
      {!rows.length && <p>Aucun produit pour ces filtres.</p>}
      {rows.length > 0 && <>
        {focus && <Details product={focus} client={Boolean(clientId)} />}
        <div className={styles.chartScroll} tabIndex={0} role="region" aria-label={clientId ? "Tableau des achats" : "Tableau des ventes"}>
          <table className={table.products}><thead><tr>{header.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{sorted.slice((page - 1) * 25, page * 25).map(row => {
              const href = link({ page, product: row.key }, "#details-produit");
              return <tr key={row.key}>
                <th scope="row"><Link href={href}>{row.photo.startsWith("https://") && <img src={row.photo} width={36} height={36} loading="lazy" alt="" />} {productName(row)}</Link></th>
                <td>{row.reference || "—"}</td>
                {!clientId && <td>{row.brand || "—"}</td>}
                <td>{categoryName(row.category)}</td><td>{row.sold}</td>
                {clientId ? <>
                  <td>{formatDate(row.first)}</td><td>{formatDate(row.last)}</td><td>{formatEuros(row.net)}</td>
                  <td>{row.gifted}</td><td><Link href={href}>Voir les achats</Link></td>
                </> : <>
                  <td>{row.gifted}</td><td>{row.customers.size}</td><td>{formatEuros(row.gross)}</td>
                  <td>{formatEuros(row.discount)}</td><td>{formatEuros(row.refund)}</td><td>{formatEuros(row.net)}</td><td>{formatDate(row.last)}</td>
                </>}
              </tr>;
            })}</tbody></table>
        </div>
        {pages > 1 && <nav className={table.pagination} aria-label="Pagination des produits">
          {page > 1 && <Link href={link({ page: page - 1 })}>Précédent</Link>}
          <span>Page {page} sur {pages}</span>
          {page < pages && <Link href={link({ page: page + 1 })}>Suivant</Link>}
        </nav>}
        {!clientId && <Charts rows={rows} focus={focus} />}
      </>}
    </>}
  </section>;
}
