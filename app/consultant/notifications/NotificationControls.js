"use client";

import { useActionState, useState, useTransition } from "react";
import { changeNotification, saveNotificationPreferences } from "./actions";
import styles from "./notifications.module.css";
import { categories } from "../../../lib/notifications/categories.mjs";

export function NotificationControls({ row }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);

  function update(operation) {
    start(async () => {
      const ok = await changeNotification(row?.id, operation);
      setError(!ok);
      if (ok) {
        window.dispatchEvent(new Event("tesami:notifications-changed"));
      }
    });
  }

  return <>
    {row ? <>
      <button type="button" disabled={pending} onClick={() => update(row.is_read ? "unread" : "read")}>
        {row.is_read ? "Marquer comme non lue" : "Marquer comme lue"}
      </button>
      <button type="button" disabled={pending} onClick={() => update("remove")}>Supprimer</button>
    </> : <button type="button" disabled={pending} onClick={() => update("all")}>Tout marquer comme lu</button>}
    {error && <span role="alert">Modification impossible.</span>}
  </>;
}

export function Preferences({ values }) {
  const [status, action, pending] = useActionState(saveNotificationPreferences, "");
  return <form action={action} className={styles.preferences}>
    {Object.entries(values).map(([type, enabled]) => <label key={type}>
      <input type="checkbox" name={type} defaultChecked={enabled} /> {categories[type]}
    </label>)}
    <button disabled={pending}>Enregistrer</button>
    {status && <p role="status">{status}</p>}
  </form>;
}
