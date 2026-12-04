import Link from "next/link";
import { createAdminSupabase } from "../../../../lib/supabase/admin";
import { requireConsultantAdmin } from "../access";
import DeleteConsultant from "../DeleteConsultant";
import styles from "../../../consultant/consultant.module.css";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
const results = { running: "En cours", failed: "À reprendre", deleted: "Supprimé" };
const subscriptions = { pending: "À vérifier", none: "Aucun", cancelled: "Clôturé", failed: "Échec de la résiliation" };
const steps = { subscription: "Abonnement", sheets: "Google Sheets", storage: "Fichiers", finish: "Finalisation" };

export default async function DeletedConsultants({ searchParams }) {
  await requireConsultantAdmin();
  const candidate = Number((await searchParams).page);
  const page = Number.isSafeInteger(candidate) && candidate > 0 && candidate < 100000 ? candidate : 1;
  const { data: rows, error, count } = await createAdminSupabase().from("consultant_deletions")
    .select("account_id,administrator,requested_at,deleted_at,reason,result,subscription_status,failed_step,lease_until", { count: "exact" })
    .order("requested_at", { ascending: false }).order("account_id")
    .range((page - 1) * 40, page * 40 - 1);

  return <main className={styles.page}>
    <Link href="/admin/consultants">← Gestion des consultants</Link>
    <h1>Consultants supprimés</h1>
    <section className={styles.panel}>
      {error && <p role="alert">Impossible de charger l’historique.</p>}
      {rows?.length === 0 && <p>Aucune suppression enregistrée.</p>}
      {!!rows?.length && <div className={styles.reviewTable}><table>
        <thead><tr><th>Compte</th><th>Date et heure</th><th>Administrateur</th><th>Motif</th><th>Résultat</th><th>Abonnement</th><th>Action</th></tr></thead>
        <tbody>{rows.map(row => {
          const expired = row.result === "running" && new Date(row.lease_until) <= new Date();
          return <tr key={row.account_id}>
            <td data-label="Compte">{row.account_id}</td>
            <td data-label="Date et heure">{date.format(new Date(row.deleted_at ?? row.requested_at))}</td>
            <td data-label="Administrateur">{row.administrator}</td>
            <td data-label="Motif">{row.reason || "—"}</td>
            <td data-label="Résultat">{expired ? results.failed : results[row.result]}{row.failed_step && " · " + steps[row.failed_step]}</td>
            <td data-label="Abonnement">{subscriptions[row.subscription_status]}</td>
            <td data-label="Action">{(expired || row.result === "failed") && <DeleteConsultant id={row.account_id} retry />}</td>
          </tr>;
        })}</tbody>
      </table></div>}
      <nav className={styles.orderNavigation} aria-label="Pagination">
        {page > 1 && <Link href={"?page=" + (page - 1)}>Précédent</Link>}
        {page * 40 < count && <Link href={"?page=" + (page + 1)}>Suivant</Link>}
      </nav>
    </section>
  </main>;
}
