"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../../../lib/supabase/client";
import { changeNotification } from "./actions";
import { NotificationControls } from "./NotificationControls";
import { formatEuros } from "../../../lib/crm/money.mjs";
import styles from "./notifications.module.css";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });

export default function NotificationBell({ owner }) {
  const [count, setCount] = useState(0);
  const [recent, setRecent] = useState([]);
  const [unavailable, setUnavailable] = useState(false);
  const refresh = useRef(null);

  useEffect(() => {
    const db = createClient();
    let version = 0;
    let active = true;
    const visible = () => db.from("notifications").select("id,title,message,action_url,metadata,is_read,created_at", { count: "exact" })
      .eq("consultant_id", owner).is("deleted_at", null);
    async function load() {
      const request = ++version;
      const [list, countResult] = await Promise.all([
        visible().order("created_at", { ascending: false }).limit(5),
        db.from("notifications").select("id", { count: "exact", head: true })
          .eq("consultant_id", owner).is("deleted_at", null).eq("is_read", false),
      ]);
      if (!active || request !== version) return;
      setUnavailable(Boolean(list.error || countResult.error));
      if (!list.error) setRecent(list.data);
      if (!countResult.error) setCount(countResult.count ?? 0);
    }
    refresh.current = load;
    const subscription = db.channel("notifications-" + owner)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "consultant_id=eq." + owner }, load)
      .subscribe(status => { if (status === "SUBSCRIBED") load(); });
    window.addEventListener("focus", load);
    window.addEventListener("tesami:notifications-changed", load);
    load();
    return () => {
      active = false;
      refresh.current = null;
      window.removeEventListener("focus", load);
      window.removeEventListener("tesami:notifications-changed", load);
      db.removeChannel(subscription);
    };
  }, [owner]);

  return <header className={styles.bar}>
    <Link href="/consultant">Mon espace consultant</Link>
    <details className={styles.bell}>
      <summary aria-label={count ? `Notifications, ${count} non lues` : "Notifications"}>
        <Bell size={22} aria-hidden="true" />
        {count > 0 && <span className={styles.badge} aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </summary>
      <section className={styles.dropdown} aria-label="Notifications récentes">
        <h2>Notifications</h2>
        {count > 0 && <NotificationControls />}
        {unavailable && <p role="status">Notifications temporairement indisponibles.</p>}
        {!unavailable && recent.length === 0 && <p>Aucune notification.</p>}
        <ul className={styles.list}>
          {recent.map(row => <li key={row.id} className={row.is_read ? undefined : styles.unread}>
            <strong>{row.title}</strong>
            <p><time dateTime={row.created_at}>{dateFormat.format(new Date(row.created_at))}</time></p>
            <p>{row.message}</p>
            {row.metadata?.reference && <p>{row.metadata.reference} · {formatEuros(row.metadata.total_cents)}</p>}
            {row.action_url && <Link href={row.action_url} onClick={() => {
              if (!row.is_read) changeNotification(row.id, "read").then(ok => { if (ok) refresh.current?.(); }).catch(() => {});
            }}>{row.metadata?.reference ? "Consulter la commande" : "Consulter"}</Link>}
          </li>)}
        </ul>
        <Link href="/consultant/notifications">Voir toutes mes notifications</Link>
      </section>
    </details>
  </header>;
}
