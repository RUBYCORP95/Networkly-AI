"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { isCustomDeliveryMode, maxCustomDeliveryModes } from "../../../lib/crm/delivery-modes.mjs";
import styles from "../consultant.module.css";
import { saveDeliveryModes } from "./actions";

function SaveButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button>;
}

export default function DeliveryModesForm({ modes, revision }) {
  const [rows, setRows] = useState(modes);
  return <form action={saveDeliveryModes} className={styles.form}>
    <input type="hidden" name="revision" value={revision} />
    {rows.map(mode => {
      const custom = isCustomDeliveryMode(mode.id);
      return <fieldset className={styles.panel} key={mode.id}>
        <legend>{mode.label || "Nouveau mode personnalisé"}</legend>
        {custom && <input type="hidden" name="custom_id" value={mode.id} />}
        <label>Libellé sur le bon<input name={mode.id + "_label"} maxLength={80} required defaultValue={mode.label} /></label>
        <label>Frais par défaut (€)<input name={mode.id + "_fee"} type="number" step="0.01" min={0} max={999999.99}
          required defaultValue={(mode.cents / 100).toFixed(2)} /></label>
        <label><input type="checkbox" name={mode.id + "_active"} defaultChecked={mode.active} /> Actif</label>
        {custom && <button type="button" onClick={() => setRows(current => current.filter(row => row.id !== mode.id))}>
          Supprimer ce mode
        </button>}
      </fieldset>;
    })}
    <button type="button" disabled={rows.filter(row => isCustomDeliveryMode(row.id)).length >= maxCustomDeliveryModes}
      onClick={() => {
        const mode = { id: "custom-" + crypto.randomUUID(), label: "", cents: 0, active: true };
        setRows(current => [...current, mode]);
      }}>Ajouter un mode personnalisé</button>
    <SaveButton />
  </form>;
}
