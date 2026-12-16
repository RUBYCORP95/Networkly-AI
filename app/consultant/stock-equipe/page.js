import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import { addStockItem, requestStockItem, resolveStockRequest, updateStockItem } from "./actions";

export const metadata = { title: "Stock d’équipe · TESAMI" };
export const dynamic = "force-dynamic";

const messages = {
  saved: "Ton stock a été enregistré.",
  requested: "Ta demande est visible par le consultant concerné.",
  duplicate: "Tu as déjà une demande en attente pour ce produit.",
  unavailable: "La quantité demandée n’est plus disponible dans le stock partagé.",
  resolved: "La demande a été mise à jour.",
  invalid: "Vérifie les informations saisies.",
  conflict: "Les informations ont changé. Vérifie les données affichées et réessaie.",
  error: "La modification n’a pas pu être enregistrée.",
};

const requestStates = {
  pending: "En attente",
  accepted: "Acceptée",
  declined: "Refusée",
  cancelled: "Annulée",
};

async function loadRows(query) {
  const rows = [];
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await query().range(offset, offset + limit - 1);
    if (error) return null;
    rows.push(...data);
    if (data.length < limit) return rows;
  }
}

function StockFields({ item }) {
  return <>
    <label>Quantité disponible<input name="quantity" type="number" min={0} max={9999999} step={1}
      defaultValue={item?.quantity ?? 1} required /></label>
    <label className={styles.stockShare}>
      <input name="shared" type="checkbox" defaultChecked={item?.shared ?? false} /> Partager avec les consultants validés TESAMI
    </label>
  </>;
}

function RequestCard({ item, received, consultantName }) {
  return <li>
    <strong>{item.consultant_stock_items?.product_name}</strong>
    <p>{received ? "Reçue de " : "Envoyée à "}{consultantName} · {item.quantity} unité{item.quantity > 1 ? "s" : ""} · {requestStates[item.status]}</p>
    {item.message && <p>{item.message}</p>}
    {item.response && <p>{item.response}</p>}
    {item.status === "pending" && <form className={styles.form}
      action={resolveStockRequest.bind(null, received ? "accepted" : "cancelled")}>
      <input type="hidden" name="id" value={item.id} />
      {received ? <>
        <label>Réponse (facultative)<textarea name="response" maxLength={500} rows={2} /></label>
        <div className={styles.orderActions}>
          <button type="submit">Accepter</button>
          <button type="submit" formAction={resolveStockRequest.bind(null, "declined")}>Refuser</button>
        </div>
      </> : <button type="submit">Annuler la demande</button>}
    </form>}
  </li>;
}

export default async function Page({ searchParams }) {
  const access = await requireConsultant(await createServerSupabase());
  if (!access.ok) redirect(access.status === 401 ? "/login?next=/consultant/stock-equipe" : "/");
  const userId = access.user.id;
  const db = createAdminSupabase();
  const [{ result, section }, own, shared, requests] = await Promise.all([
    searchParams,
    loadRows(() => db.from("consultant_stock_items").select("id,product_name,reference,quantity,shared,revision")
      .eq("owner_id", userId).order("product_name").order("id")),
    loadRows(() => db.from("consultant_team_stock").select("id,product_name,reference,quantity,owner_name")
      .neq("owner_id", userId).order("product_name").order("id")),
    loadRows(() => db.from("consultant_stock_requests")
      .select("id,owner_id,requester_id,quantity,message,response,status,consultant_stock_items(product_name)")
      .or("requester_id.eq." + userId + ",owner_id.eq." + userId)
      .order("created_at", { ascending: false }).order("id")),
  ]);
  const consultantIds = [...new Set((requests ?? []).map(item => item.owner_id === userId ? item.requester_id : item.owner_id))];
  const otherConsultants = consultantIds.length
    ? await db.from("lead_team_memberships").select("user_id,applicant_name").in("user_id", consultantIds)
    : { data: [] };
  const names = new Map((otherConsultants.data ?? []).map(item => [item.user_id, item.applicant_name]));
  const notice = id => id === section && Object.hasOwn(messages, result)
    ? <p className={styles.notice} role="status">{messages[result]}</p> : null;

  return <main className={styles.page}>
    <Link href="/consultant">← Espace Consultant</Link>
    <h1>Stock d’équipe</h1>
    <nav className={styles.orderActions} aria-label="Sections du stock">
      <a href="#mon-stock">Mon stock</a>
      <a href="#stock-equipe">Stock partagé</a>
      <a href="#demandes">Mes demandes</a>
    </nav>

    <section id="mon-stock" className={styles.panel}>
      <h2>Mon stock</h2>
      {notice("mon-stock")}
      <p>Ajoute tes produits et mets à jour les quantités à la main. Le partage se choisit produit par produit.</p>
      <form className={styles.form} action={addStockItem}>
        <input type="hidden" name="id" value={randomUUID()} />
        <label>Produit<input name="product_name" maxLength={120} required /></label>
        <label>Référence (facultative)<input name="reference" maxLength={80} /></label>
        <StockFields />
        <div className={styles.orderActions}><button type="submit">Ajouter au stock</button></div>
      </form>
      {own ? <ul className={styles.trips}>{own.map(item => <li key={item.id}>
        <strong>{item.product_name}</strong>{item.reference && <p>Référence {item.reference}</p>}
        <form key={item.revision} className={styles.form} action={updateStockItem}>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="revision" value={item.revision} />
          <StockFields item={item} />
          <div className={styles.orderActions}><button type="submit">Enregistrer la disponibilité</button></div>
        </form>
      </li>)}</ul> : <p role="alert">Ton stock est temporairement indisponible.</p>}
    </section>

    <section id="stock-equipe" className={styles.panel}>
      <h2>Stock partagé</h2>
      {notice("stock-equipe")}
      {shared ? shared.length ? <ul className={styles.trips}>{shared.map(item => <li key={item.id}>
        <strong>{item.product_name}</strong>
        <p>{item.reference && "Réf. " + item.reference + " · "}{item.owner_name} · {item.quantity} disponible{item.quantity > 1 ? "s" : ""}</p>
        <details>
          <summary>Demander ce produit</summary>
          <form className={styles.form} action={requestStockItem}>
            <input type="hidden" name="id" value={item.id} />
            <label>Quantité souhaitée<input name="quantity" type="number" min={1} max={item.quantity} defaultValue={1} required /></label>
            <label>Message au consultant (facultatif)<textarea name="message" maxLength={500} rows={2} /></label>
            <button type="submit">Envoyer la demande</button>
          </form>
        </details>
      </li>)}</ul> : <p>Aucun produit n’est partagé pour le moment.</p> : <p role="alert">Le stock partagé est temporairement indisponible.</p>}
    </section>

    <section id="demandes" className={styles.panel}>
      <h2>Mes demandes</h2>
      {notice("demandes")}
      {requests ? requests.length ? <ul className={styles.trips}>{requests.map(item => {
        const received = item.owner_id === userId;
        const otherId = received ? item.requester_id : item.owner_id;
        return <RequestCard key={item.id} item={item} received={received} consultantName={names.get(otherId) || "Consultant TESAMI"} />;
      })}</ul> : <p>Aucune demande pour le moment.</p> : <p role="alert">Les demandes sont temporairement indisponibles.</p>}
    </section>
  </main>;
}
