"use client";

import { useState } from "react";
import styles from "./inspirations.module.css";

const aliases = { "T.FORD": "T. FORD", "TOM FORD": "T. FORD", "LOUIS VUITTON": "L. VUITTON", "J.P GAULTIER": "JP. GAULTIER" };
const brandOf = item => aliases[item.brand] ?? item.brand;
const fold = text => text.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{M}/gu, "");

export default function InspirationCards({ id, items }) {
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const brands = [...new Set(items.map(brandOf))].sort((a, b) => a.localeCompare(b, "fr"));
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  const visible = items.filter(item => {
    const text = fold([item.ref, item.name, item.brand, brandOf(item)].join(" "));
    return (!brand || brandOf(item) === brand) && words.every(word => text.includes(word));
  });

  return <>
    <p>Retrouve les inspirations olfactives par numéro, parfum ou maison.</p>
    <div className={styles.filters}>
      <label>Rechercher<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ex. 94, Sauvage, Dior" /></label>
      <label>Maison<select value={brand} onChange={event => setBrand(event.target.value)}>
        <option value="">Toutes les maisons</option>
        {brands.map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <p aria-live="polite">{visible.length} {visible.length > 1 ? "références" : "référence"}</p>
    {visible.length ? <ul className={styles.cards}>{visible.map(item => (
      <li key={item.ref}>
        <div className={styles.visual}>
          <img alt="" loading="lazy" decoding="async" src={`/catalogue/${id}/inspirations/photo/${item.ref}`} />
          <span>N° {item.ref}</span>
        </div>
        <div className={styles.details}><p>{item.brand}</p><h2>{item.name}</h2></div>
      </li>
    ))}</ul> : <p>Aucune inspiration ne correspond à cette recherche.</p>}
  </>;
}
