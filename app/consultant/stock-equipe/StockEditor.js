"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveStockRows } from "./actions";
import css from "./stock.module.css";

export default function StockEditor({ items }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(new Set());

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes = [];
    for (const { id, revision, quantity, shared } of items) {
      const value = Number(form.get(id));
      const checked = form.has("share-" + id);
      if (value !== quantity || checked !== shared) {
        changes.push({ id, revision, quantity: value, shared: checked });
      }
    }
    if (!changes.length) return setMessage("Aucune modification à enregistrer.");
    setBusy(true);
    const pending = new Set(changes.map(row => row.id));
    try {
      for (let i = 0; i < changes.length; i += 50) {
        setMessage("Enregistrement… " + i + " / " + changes.length);
        const saved = await saveStockRows(changes.slice(i, i + 50));
        saved.forEach(id => pending.delete(id));
      }
    } catch {
      // Keep all unconfirmed rows marked until the server state is refreshed.
    } finally {
      setFailed(pending);
      setMessage(pending.size
        ? "Enregistrement incomplet. Vérifie les lignes signalées après actualisation."
        : "Toutes les modifications sont enregistrées.");
      router.refresh();
      setBusy(false);
    }
  }

  if (!items.length) return <p>Ton stock est vide.</p>;
  return <form onSubmit={save} onChange={() => setMessage("")}>
    <p>Coche « Partager » pour rendre un produit disponible aux consultants validés TESAMI.</p>
    <div className={css.bar}>
      <button disabled={busy} type="submit">{busy ? "Enregistrement…" : "Enregistrer tout"}</button>
      <span role="status">{message}</span>
    </div>
    <div className={css.row}><strong>Produit / Réf.</strong><strong>Quantité</strong><strong>Partager</strong></div>
    {items.map(item => <div key={item.id + ":" + item.revision} className={css.row}>
      <div><strong>{item.product_name}</strong>
        {item.reference && <small>{item.reference}</small>}
        {failed.has(item.id) && <small role="alert">À vérifier</small>}
      </div>
      <input aria-label={"Quantité de " + item.product_name} type="number" name={item.id}
        min="0" max="9999999" step="1" defaultValue={item.quantity} required disabled={busy} />
      <input aria-label={"Partager " + item.product_name} name={"share-" + item.id}
        type="checkbox" defaultChecked={item.shared} disabled={busy} />
    </div>)}
  </form>;
}
