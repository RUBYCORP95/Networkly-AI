"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { loadNotifications } from "./load-notifications";
import styles from "./consultant.module.css";

const format = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const key = id => "tesami:notifications:" + id;

function saved(id) {
  try {
    const value = JSON.parse(localStorage.getItem(key(id)));
    if (Array.isArray(value)) return value;
  } catch {}
  return [];
}

export default function Notifications() {
  const [feed, setFeed] = useState(null);
  const [read, setRead] = useState([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false, busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const next = await loadNotifications();
        if (stopped) return;
        setFeed(next);
        setFailed(!next);
        if (next) setRead(saved(next.userId));
      } catch {
        if (!stopped) setFailed(true);
      } finally { busy = false; }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const items = feed?.items || [];
  const unread = items.filter(item => !read.includes(item.id));
  function mark(ids) {
    const updated = [...new Set([...ids, ...read, ...saved(feed.userId)])].slice(0, 500);
    setRead(updated);
    try { localStorage.setItem(key(feed.userId), JSON.stringify(updated)); } catch {}
  }
  return <section className={styles.panel} aria-label="Notifications">
    <div className={styles.alertHeader}>
      <Bell size={20} aria-hidden="true" />
      <strong aria-live="polite">Notifications {unread.length > 0 && "· " + unread.length + " non lue" + (unread.length > 1 ? "s" : "")}</strong>
      {unread.length > 0 && <button onClick={() => mark(unread.map(item => item.id))}>Tout marquer comme lu</button>}
    </div>
    {failed || feed?.partial ? <p role="status">Certaines notifications sont indisponibles. Nouvelle tentative automatique.</p>
      : !feed ? <p>Chargement…</p> : !items.length && <p>Aucune notification pour le moment.</p>}
    {items.length > 0 && <div className={styles.alertList}>
      {[...unread, ...items.filter(item => read.includes(item.id))].map(item =>
        <Link key={item.id} href={item.href} onClick={() => mark([item.id])} data-unread={!read.includes(item.id)}>
          <span>{!read.includes(item.id) && "● "}{item.title}{item.detail && " · " + item.detail}</span>
          <small>{item.stock && "Demande du "}{format.format(new Date(item.date))}</small>
        </Link>)}
    </div>}
  </section>;
}
