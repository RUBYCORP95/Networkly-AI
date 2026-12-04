import Link from "next/link";
import { createServerSupabase } from "../../../lib/supabase/server";
import { categories, emailPreferences } from "../../../lib/notifications/categories.mjs";
import { afterDays, isDate } from "../../../lib/crm/dates.mjs";
import { formatEuros } from "../../../lib/crm/money.mjs";
import { NotificationControls, Preferences } from "./NotificationControls";
import styles from "../consultant.module.css";
import ui from "./notifications.module.css";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const day = value => isDate(value) ? value : "";
const parisOffset = new Intl.DateTimeFormat("en", { timeZone: "Europe/Paris", timeZoneName: "longOffset" });
const midnight = date => {
  const offset = parisOffset.formatToParts(new Date(date + "T00:00:00Z"))
    .find(part => part.type === "timeZoneName").value.slice(3);
  return date + "T00:00:00" + offset;
};

export default async function NotificationsPage({ searchParams }) {
  const params = await searchParams;
  const db = await createServerSupabase();
  const type = typeof params.type === "string" && Object.hasOwn(categories, params.type) ? params.type : "";
  const status = ["read", "unread"].includes(params.status) ? params.status : "";
  const from = day(params.from);
  const to = day(params.to);
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page, 10) || 1));
  const size = 25;
  const query = db.from("notifications").select("id,type,title,message,action_url,metadata,is_read,created_at", { count: "exact" })
    .is("deleted_at", null).order("created_at", { ascending: false }).order("id").range((page - 1) * size, page * size - 1);
  if (type) query.eq("type", type);
  if (status) query.eq("is_read", status === "read");
  if (from) query.gte("created_at", midnight(from));
  if (to) query.lt("created_at", midnight(afterDays(to, 1)));
  const [notifications, preferences] = await Promise.all([
    query, db.from("notification_email_preferences").select("type,enabled"),
  ]);
  const values = { ...emailPreferences, ...Object.fromEntries((preferences.data ?? []).map(row => [row.type, row.enabled])) };
  const pageLink = number => "?" + new URLSearchParams({ type, status, from, to, page: number });
  return <main className={styles.page}>
    <h1>Mes notifications</h1>
    <form method="get" className={styles.form}>
      <label>Catégorie <select name="type" defaultValue={type}><option value="">Toutes</option>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Statut <select name="status" defaultValue={status}>
        <option value="">Toutes</option><option value="unread">Non lues</option><option value="read">Lues</option>
      </select></label>
      <label>Du <input type="date" name="from" defaultValue={from} /></label>
      <label>Au <input type="date" name="to" defaultValue={to} /></label>
      <button>Filtrer</button>
    </form>
    <NotificationControls />
    {notifications.error ? <p role="alert">Historique indisponible.</p> :
      notifications.data.length === 0 ? <p>Aucune notification.</p> : <ul className={ui.list}>
      {notifications.data.map(row => <li key={row.id} className={row.is_read ? undefined : ui.unread}>
        <strong>{row.title}</strong>
        <p><time dateTime={row.created_at}>{dateFormat.format(new Date(row.created_at))}</time></p>
        <p>{row.message}</p>
        {row.metadata?.reference && <p>{row.metadata.reference} · {formatEuros(row.metadata.total_cents)}</p>}
        <div className={ui.actions}>
          {row.action_url && <Link href={row.action_url}>Consulter</Link>}
          <NotificationControls row={row} />
        </div>
      </li>)}
    </ul>}
    <nav className={ui.actions} aria-label="Pages des notifications">
      {page > 1 && <Link href={pageLink(page - 1)}>Page précédente</Link>}
      {notifications.count > page * size && <Link href={pageLink(page + 1)}>Page suivante</Link>}
    </nav>
    <section className={styles.panel}>
      <h2>Préférences e-mail</h2>
      {preferences.error ? <p role="alert">Préférences indisponibles.</p> : <Preferences values={values} />}
    </section>
  </main>;
}
