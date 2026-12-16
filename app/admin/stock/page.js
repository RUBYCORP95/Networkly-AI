import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveUser } from "../../../lib/auth/active-user";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../../consultant/consultant.module.css";
import css from "../../consultant/stock/stock.module.css";
async function admin() {
  const access = await requireActiveUser(await createServerSupabase());
  if (
    !access.ok ||
    !access.profile.is_admin ||
    access.profile.account_status === "suspended"
  )
    redirect("/");
  return access.user.id;
}
async function resolve(form) {
  "use server";
  const uid = await admin();
  const { error } = await createAdminSupabase().rpc("tesami_resolve", {
    uid,
    ticket: form.get("ticket"),
    action: form.get("action"),
    note: form.get("note"),
  });
  redirect("/admin/stock?result=" + (error ? "error" : "ok"));
}
export default async function Page({ searchParams }) {
  const uid = await admin();
  const { result } = await searchParams;
  const { data, error } = await createAdminSupabase()
    .from("tesami_cases")
    .select(
      "*,tesami_requests(amount,delivery,contact,buyer,tesami_stock(owner_id,public_catalogue_products(reference,title)))",
    )
    .order("closed", { nullsFirst: true, ascending: false })
    .order("opened", { ascending: false });
  return (
    <main className={styles.page}>
      <Link href="/admin">← Administration</Link>
      <h1>Litiges de stock</h1>
      <div className={css.stock}>
        {result && (
          <p role="status">
            {result === "ok"
              ? "Décision enregistrée."
              : "Décision refusée. Vérifie le dossier."}
          </p>
        )}
        {error ? (
          <p>Chargement impossible.</p>
        ) : !data.length ? (
          <p>Aucun litige.</p>
        ) : (
          data.map((c) => {
            const r = c.tesami_requests,
              p = r.tesami_stock.public_catalogue_products;
            return (
              <article key={c.id}>
                <b>
                  {p.reference} · {p.title} × {r.amount}
                </b>
                <p>
                  {r.delivery} ·{" "}
                  {new Date(c.opened).toLocaleDateString("fr-FR")} · Signalement
                  du {c.reporter === r.buyer ? "demandeur" : "propriétaire"}
                </p>
                <p>{c.reason}</p>
                {c.closed ? (
                  <p>
                    {c.outcome === "release" ? "Annulation" : "Reprise"} ·{" "}
                    {c.decision}
                  </p>
                ) : [r.buyer, r.tesami_stock.owner_id].includes(uid) ? (
                  <p>Un autre administrateur doit statuer.</p>
                ) : (
                  <>
                    <p>Contact du demandeur · {r.contact}</p>
                    <form action={resolve}>
                      <input type="hidden" name="ticket" value={c.id} />
                      <label>
                        Motif communiqué aux deux parties
                        <input
                          name="note"
                          required
                          minLength={4}
                          maxLength={500}
                        />
                      </label>
                      <select
                        aria-label="Décision"
                        required
                        name="action"
                        defaultValue=""
                      >
                        <option value="">Choisir une décision</option>
                        <option value="resume">Autoriser la réception</option>
                        <option value="release">
                          Annuler et libérer le stock
                        </option>
                      </select>
                      <button>Clore le dossier</button>
                    </form>
                  </>
                )}
              </article>
            );
          })
        )}
      </div>
    </main>
  );
}
