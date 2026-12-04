import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getConsultantAdmin } from "../consultants/access";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { publishAnnouncement, retryNotificationEmail } from "./actions";
import styles from "../../consultant/notifications/notifications.module.css";

const results = {
  queued: "E-mail remis en file d’attente.", published: "Annonce publiée.",
  invalid: "Vérifie les champs renseignés.", failed: "Action impossible.",
  noRecipient: "Aucune nouvelle notification créée pour ce destinataire.",
};
const labels = { queued: "En attente", sending: "En cours", sent: "Envoyé", failed: "Échec" };
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

export default async function AdminNotifications({ searchParams }) {
  const { status } = await getConsultantAdmin();
  if (status === 401) redirect("/login?next=/admin/notifications");
  if (status !== 200) redirect("/");
  const { result, page: pageParam, state: filter } = await searchParams;
  const page = Math.min(10000, Math.max(1, Number.parseInt(pageParam, 10) || 1));
  const size = 25;
  const db = createAdminSupabase();
  const list = db.from("notification_emails")
    .select("id,audience,state,total_attempts,last_error,sent_at,attempted_at,notifications(consultant_id,title,metadata,created_at)", { count: "exact" })
    .order("attempted_at", { ascending: false, nullsFirst: false }).order("id").range((page - 1) * size, page * size - 1);
  if (["queued", "sending", "sent", "failed"].includes(filter)) list.eq("state", filter);
  const [notifications, sent, failed, emails] = await Promise.all([
    db.from("notifications").select("id", { count: "exact", head: true }),
    ...["sent", "failed"].map(state => db.from("notification_emails").select("id", { count: "exact", head: true }).eq("state", state)),
    list,
  ]);
  const ids = [...new Set((emails.data ?? []).map(row => row.notifications?.consultant_id).filter(Boolean))];
  const profiles = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
  const names = new Map((profiles.data ?? []).map(profile => [profile.id, profile.full_name]));
  const pageLink = number => "?" + new URLSearchParams({ page: number, state: filter ?? "" });
  return <main className="adminpage">
    <Link href="/admin">← Administration TESAMI</Link>
    <div className="admincard">
      <h1>Notifications et e-mails</h1>
      {Object.hasOwn(results, result ?? "") && <p role="status">{results[result]}</p>}
      <dl className="admin-metrics">
        {[[notifications, "Notifications générées"], [sent, "E-mails envoyés"], [failed, "E-mails en échec"]]
          .map(([metric, label]) => <div key={label}><dt>{label}</dt><dd>{metric.count ?? "—"}</dd></div>)}
      </dl>
      <form method="get" className={styles.actions}>
        <label>État <select name="state" defaultValue={filter ?? ""}>
          <option value="">Tous</option>
          {Object.entries(labels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <button>Filtrer</button>
      </form>
      {emails.error ? <p role="alert">Journal des envois indisponible.</p> : <ul className={styles.list}>
        {(emails.data ?? []).map(row => {
          const note = row.notifications;
          const timestamp = row.sent_at ?? row.attempted_at ?? note?.created_at;
          return <li key={row.id}>
            <strong>{note?.title} · {labels[row.state]}</strong>
            <p>Consultant : {names.get(note?.consultant_id) || note?.consultant_id} · Destinataire : {row.audience === "consultant" ? "consultant" : "client"}</p>
            <p>{note?.metadata?.reference && "Commande " + note.metadata.reference + " · "}
              {timestamp && <time dateTime={timestamp}>{dateFormat.format(new Date(timestamp))}</time>} · {row.total_attempts} tentative(s)</p>
            {row.last_error && <p>{row.last_error}</p>}
            {row.state === "failed" && <form action={retryNotificationEmail}>
              <input type="hidden" name="id" value={row.id} /><button>Relancer l’envoi</button>
            </form>}
          </li>;
        })}
      </ul>}
      <nav className={styles.actions} aria-label="Pages du journal">
        {page > 1 && <Link href={pageLink(page - 1)}>Page précédente</Link>}
        {emails.count > page * size && <Link href={pageLink(page + 1)}>Page suivante</Link>}
      </nav>
    </div>
    <section className="admincard">
      <h2>Publier une annonce</h2>
      <form action={publishAnnouncement}>
        <input type="hidden" name="event" value={randomUUID()} />
        <p><label>Identifiant du consultant <input name="consultant" placeholder="Laisser vide pour tous les consultants" /></label></p>
        <p><label>Titre <input name="heading" required maxLength={120} /></label></p>
        <p><label>Message <textarea name="body" required maxLength={2000} /></label></p>
        <p><label><input type="checkbox" name="email" /> Envoyer aussi par e-mail selon les préférences</label></p>
        <button>Publier l’annonce</button>
      </form>
    </section>
  </main>;
}
