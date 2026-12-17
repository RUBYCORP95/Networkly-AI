import { randomUUID } from "node:crypto";
import { imageUrl } from "../../../lib/public-catalogue/visuals.mjs";
import stockPhotos from "./stock-photos.json";
import SharedCatalogue from "./SharedCatalogue";
import { catalogueContact } from "../../../lib/public-catalogue/model.mjs";
import { stockLocation } from "./location.mjs";
import StockImport from "./StockImport";
import StockEditor from "./StockEditor";
import stock from "./stock.module.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import { addStockItem, resolveStockRequest } from "./actions";
import { loadRows } from "./queries.mjs";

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
  "excel-skipped": "Les lignes valides ont été traitées. Première erreur ci-dessous.",
  "excel-saved": "Import terminé.",
  "excel-file": "Utilise un fichier Excel (.xlsx) ou Numbers (.numbers) non protégé. Si besoin, exporte le fichier Numbers en Excel.",
  "excel-empty": "Aucune ligne de produit à importer.",
  "excel-headers": "Le fichier doit avoir les colonnes Référence et Quantité dans la première ligne renseignée. Tu peux utiliser le modèle Excel.",
  "excel-row": "Vérifie la référence et saisis une quantité entière entre 0 et 9 999 999.",
  "excel-duplicate": "Cette référence apparaît plusieurs fois dans le fichier.",
  "excel-catalogue": "Référence inconnue ou ambiguë dans le catalogue. Aucun changement enregistré.",
  "excel-ambiguous": "Plusieurs produits de ton stock correspondent à cette ligne. Rends leur référence unique avant de réessayer.",
  "excel-size": "Prépare un fichier .xlsx ou .numbers de 2 Mo maximum et jusqu’à 2 000 produits. Supprime les lignes et colonnes inutilisées.",
  "excel-error": "L’import Excel n’a pas pu être enregistré. Réessaie dans quelques instants.",
};

const requestStates = {
  pending: "En attente",
  accepted: "Acceptée",
  declined: "Refusée",
  cancelled: "Annulée",
};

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
  const [{ result, section, line, skipped, added, changed, unchanged }, own, shared, requests] = await Promise.all([
    searchParams,
    loadRows(() => db.from("consultant_stock_items").select("id,product_name,reference,quantity,shared,revision")
      .eq("owner_id", userId).order("product_name").order("id")),
    loadRows(() => db.from("consultant_team_stock").select("id,product_name,reference,quantity,owner_id,owner_name")
      .order("product_name").order("id")),
    loadRows(() => db.from("consultant_stock_requests")
      .select("id,stock_id,owner_id,requester_id,quantity,message,response,status,consultant_stock_items(product_name)")
      .or("requester_id.eq." + userId + ",owner_id.eq." + userId)
      .order("created_at", { ascending: false }).order("id")),
  ]);
  const contacts = new Map();
  const owners = [...new Set((shared ?? []).map(item => item.owner_id))];
  for (let i = 0; i < owners.length; i += 100) {
    const ids = owners.slice(i, i + 100);
    const [profiles, catalogues] = await Promise.all([
      db.from("crm_seller_profiles").select("owner_id,name,address,email,phone").in("owner_id", ids),
      db.from("public_catalogues").select("owner_id,contact_email,contact_phone")
        .eq("enabled", true).in("owner_id", ids),
    ]);
    const active = new Map((catalogues.data ?? []).map(row => [row.owner_id, row]));
    for (const profile of profiles.data ?? []) {
      const config = active.get(profile.owner_id);
      const { email, phone } = config ? catalogueContact(config, profile) : {};
      contacts.set(profile.owner_id, { ...stockLocation(profile.address), professionalName: profile.name?.trim(), email, phone });
    }
  }
  const catalogue = shared?.length ? await loadRows(() => db.from("stock_import_products")
    .select("reference,title,category,photo_url").order("id")) : [];
  const key = value => value?.trim().toUpperCase();
  const byReference = new Map();
  const byName = new Map();
  for (const product of catalogue ?? []) {
    if (product.reference) byReference.set(key(product.reference), product);
    const name = key(product.title);
    byName.set(name, byName.has(name) ? null : product);
  }
  function visual(item) {
    const product = key(item.reference) ? byReference.get(key(item.reference)) : byName.get(key(item.product_name));
    const ref = key(item.reference);
    const fallback = ref && Object.hasOwn(stockPhotos, ref) ? stockPhotos[ref] : undefined;
    return { photo: imageUrl(product?.photo_url)?.href || fallback, category: product?.category || "Sans catégorie" };
  }
  const pending = new Set((requests ?? [])
    .filter(row => row.requester_id === userId && row.status === "pending")
    .map(row => row.stock_id));
  const products = (shared ?? []).map(({ owner_id, ...item }) => {
    const { professionalName, ...contact } = contacts.get(owner_id) ?? {};
    const owner_name = item.owner_name === "Consultant TESAMI" && professionalName && !professionalName.includes("@")
      ? professionalName : item.owner_name;
    return { ...item, pending: pending.has(item.id), owner_name, ...visual(item), mine: owner_id === userId, ...contact };
  });
  const consultantIds = [...new Set((requests ?? []).map(item => item.owner_id === userId ? item.requester_id : item.owner_id))];
  const otherConsultants = consultantIds.length
    ? await db.from("lead_team_memberships").select("user_id,applicant_name").in("user_id", consultantIds)
    : { data: [] };
  const names = new Map((otherConsultants.data ?? []).map(item => [item.user_id, item.applicant_name]));
  const hasLine = typeof line === "string" && /^[1-9]\d{0,3}$/.test(line);
  const hasCounts = [added, changed, unchanged].every(value => typeof value === "string" && /^\d{1,4}$/.test(value));
  const notice = id => id === section && Object.hasOwn(messages, result) ? <p className={styles.notice} role="status">
    {messages[result]}
    {result === "excel-skipped" && /^\d{1,4}$/.test(skipped) && <> Lignes ignorées : {skipped}.</>}
    {result === "excel-saved" && hasCounts && <> {added} ajoutées, {changed} mises à jour, {unchanged} inchangées.</>}
    {typeof result === "string" && result.startsWith("excel-") && result !== "excel-saved" && hasLine && <> Ligne {line} du fichier.</>}
  </p> : null;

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
      <p>Pour importer ton stock, remplis une ligne par produit dans le modèle. Seules les colonnes Référence et Quantité sont obligatoires.</p>
      <div className={styles.orderActions}>
        <a className={styles.crmAction} href="/consultant/stock-equipe/excel?export=template" download>Télécharger le modèle Excel vierge</a>
      </div>
      <div className={stock.importBox}>
        <h3>Importer mon stock</h3>
        <div className={styles.orderActions}>
          <a href="/consultant/stock-equipe/excel?export=mine" download>Exporter mon stock</a>
        </div>
        <p>Dans le premier tableau, indique uniquement la référence et la quantité. Utilise le format Texte pour conserver les zéros en début de référence. Le nom vient du catalogue. La quantité remplace celle en stock. Le partage reste inchangé et les nouveaux produits sont privés.</p>
        <p>Les lignes en erreur sont signalées sans bloquer les autres. Pour une référence répétée, seule la première ligne valide est retenue.</p>
        <StockImport />
      </div>
      <form className={styles.form} action={addStockItem}>
        <input type="hidden" name="id" value={randomUUID()} />
        <label>Produit<input name="product_name" maxLength={120} required /></label>
        <label>Référence (facultative)<input name="reference" maxLength={80} /></label>
        <StockFields />
        <div className={styles.orderActions}><button type="submit">Ajouter au stock</button></div>
      </form>
      {own ? <StockEditor items={own} /> : <p role="alert">Ton stock est temporairement indisponible.</p>}
    </section>

    <section id="stock-equipe" className={styles.panel}>
      <h2>Stock partagé</h2>
      <p>Seuls les produits partagés avec une quantité supérieure à zéro apparaissent ici.</p>
      {notice("stock-equipe")}
      <div className={styles.orderActions}>
        <a href="/consultant/stock-equipe/excel?export=team" download>Exporter le stock total (Excel)</a>
      </div>
      {shared ? <SharedCatalogue products={products} /> :
        <p role="alert">Le stock partagé est temporairement indisponible.</p>}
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

