"use client";

import { groupStock } from "./group-stock.mjs";
import { useActionState, useMemo, useState } from "react";
import { Package } from "lucide-react";
import { requestStockItem } from "./actions";
import styles from "../consultant.module.css";
import stock from "./stock.module.css";

const compare = new Intl.Collator("fr", { numeric: true, sensitivity: "base" }).compare;
const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export default function SharedCatalogue({ products }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("az");
  const groups = useMemo(() => groupStock(products), [products]);
  if (!products.length) return <p>Aucun produit n’est partagé pour le moment.</p>;
  const categories = [...new Set(products.map(item => item.category))].sort(compare);
  const search = normalize(query);
  const results = groups.filter(item => (!category || category === item.category) &&
    item.offers.some(offer => normalize(offer.product_name + " " + (offer.reference || "")).includes(search))
  ).sort((a, b) => {
    const name = compare(a.product_name, b.product_name);
    if (sort === "category") return compare(a.category, b.category) || name;
    if (sort === "quantity") return b.quantity - a.quantity || name;
    return sort === "za" ? -name : name;
  });

  return <>
    <div className={styles.form}>
      <label>Rechercher un produit<input type="search" placeholder="Nom ou référence" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label>Catégorie<select value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">Toutes les catégories</option>
        {categories.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Trier par<select value={sort} onChange={e => setSort(e.target.value)}>
        <option value="az">Nom de A à Z</option>
        <option value="za">Nom de Z à A</option>
        <option value="category">Catégorie puis nom</option>
        <option value="quantity">Quantité décroissante</option>
      </select></label>
    </div>
    <p role="status">{results.length ? results.length + " résultat" + (results.length > 1 ? "s" : "") : "Aucun produit ne correspond à ta recherche."}</p>
    <ul className={stock.shared}>{results.map(item => <li key={item.id}>
      <details>
        <summary>
          <span className={stock.photo}>
            <Package size={44} aria-hidden="true" />
            {item.photo && <img src={item.photo} alt="" loading="lazy" referrerPolicy="no-referrer"
              onError={e => { e.currentTarget.hidden = true; }} />}
          </span>
          <small>{item.category}{item.reference && " · Réf. " + item.reference}</small>
          <strong>{item.product_name}</strong>
          <strong>Stock total · {item.quantity}</strong>
          <span>{item.offers.map(offer => <span key={offer.id} className={stock.owner}>
            {offer.owner_name}{offer.department && " · " + offer.department}
          </span>)}</span>
        </summary>
        {item.offers.map(item => <div key={item.id} className={stock.info}>
          <strong>{item.owner_name}{item.mine && " · Mon stock"}</strong>
          <p>{item.city ? item.city + " (" + item.department + ")" : item.department ? "Département " + item.department : "Ville non renseignée"}</p>
          {item.phone && <p><a href={"tel:" + item.phone}>{item.phone}</a></p>}
          {item.email && <p><a href={"mailto:" + item.email}>{item.email}</a></p>}
          {!item.phone && !item.email && <p>Coordonnées non publiées</p>}
          <p>Quantité disponible · {item.quantity}</p>
          {!item.mine && (item.pending
            ? <p role="status" className={styles.notice}>Demande envoyée à {item.owner_name} · En attente de réponse</p>
            : <StockRequest item={item} />)}
        </div>)}
      </details>
    </li>)}</ul>
  </>;
}

function StockRequest({ item }) {
  const [result, submit, sending] = useActionState(requestStockItem, null);
  const [quantity, setQuantity] = useState("1");
  const [message, setMessage] = useState("");
  const feedback = {
    requested: "Demande envoyée.",
    duplicate: "Une demande est déjà en attente.",
    invalid: "Vérifie la quantité et le message.",
    unavailable: "Cette quantité n’est plus disponible.",
    error: "Envoi impossible. Réessaie dans un instant.",
  };

  return <form className={styles.form} action={submit}>
    <input type="hidden" name="id" value={item.id} />
    <label>Quantité souhaitée<input name="quantity" type="number" min={1} max={item.quantity}
      value={quantity} onChange={event => setQuantity(event.target.value)} readOnly={sending} required /></label>
    <label>Message au consultant (facultatif)<textarea name="message" maxLength={500} rows={2}
      value={message} onChange={event => setMessage(event.target.value)} readOnly={sending} /></label>
    <button type="submit" disabled={sending}>
      {sending ? "Envoi…" : "Demander à " + item.owner_name}
    </button>
    <span role="status">{!sending && feedback[result]}</span>
  </form>;
}
