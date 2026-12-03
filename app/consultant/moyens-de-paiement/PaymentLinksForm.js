"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { maxPaymentMethods, paymentLabelLimit, paymentTypes, paymentUrlLimit } from "../../../lib/crm/payment-links.mjs";
import styles from "../consultant.module.css";
import { saveMethods } from "./actions";

function SaveButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button>;
}

export default function PaymentLinksForm({ methods, revision }) {
  const [rows, setRows] = useState(methods);
  const update = (index, values) => setRows(current => current.map((row, i) => i === index ? { ...row, ...values } : row));
  function move(index, offset) {
    const next = [...rows];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setRows(next);
  }
  return <form action={saveMethods} className={styles.form}>
    <input type="hidden" name="methods" value={JSON.stringify(rows)} />
    <input type="hidden" name="revision" value={revision} />
    {!rows.length && <p>Aucun moyen de paiement configuré.</p>}
    {rows.map((row, index) => <fieldset className={styles.panel} key={row.id}>
      <legend>{row.label || "Nouveau moyen de paiement"}</legend>
      <label>Type<select value={row.type} onChange={event => {
        const type = event.target.value;
        update(index, { type, label: !row.label || row.label === paymentTypes[row.type].label ? paymentTypes[type].label : row.label });
      }}>
        {Object.entries(paymentTypes).map(([type, value]) => <option key={type} value={type}>{value.label}</option>)}
      </select></label>
      <label>Nom affiché<input required maxLength={paymentLabelLimit} value={row.label} onChange={e => update(index, { label: e.target.value })} /></label>
      <label>Lien de paiement HTTPS (facultatif)<input type="url" maxLength={paymentUrlLimit} value={row.url} onChange={e => update(index, { url: e.target.value })} /></label>
      <label>{paymentTypes[row.type].instructions}<textarea maxLength={2000} value={row.instructions} onChange={e => update(index, { instructions: e.target.value })} /></label>
      <label><input type="checkbox" checked={row.active} onChange={e => update(index, { active: e.target.checked, default: e.target.checked && row.default })} /> Actif</label>
      <label><input type="checkbox" checked={row.default} disabled={!row.active} onChange={e =>
        setRows(rows.map((method, i) => ({ ...method, default: i === index && e.target.checked })))} /> Par défaut</label>
      <div className={styles.orderNavigation}>
        <button type="button" disabled={index === 0} onClick={() => move(index, -1)}>Monter</button>
        <button type="button" disabled={index === rows.length - 1} onClick={() => move(index, 1)}>Descendre</button>
        <button type="button" onClick={() => setRows(rows.filter(method => method.id !== row.id))}>Supprimer</button>
      </div>
    </fieldset>)}
    <button type="button" disabled={rows.length >= maxPaymentMethods} onClick={() => setRows([...rows, {
      id: crypto.randomUUID(), type: "custom", label: "", url: "", instructions: "", active: true, default: false,
    }])}>Ajouter un moyen de paiement</button>
    <SaveButton />
  </form>;
}
