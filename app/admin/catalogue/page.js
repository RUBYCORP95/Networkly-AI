import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveUser } from "../../../lib/auth/active-user";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { cataloguePath } from "../../../lib/public-catalogue/server";
import { catalogueVisualPath, catalogueVisualUrl } from "../../../lib/public-catalogue/visuals.mjs";
import styles from "../../consultant/consultant.module.css";
import { saveCatalogueStock, savePromo, toggleCatalogue } from "./actions";
import ProductForm from "./ProductForm";
import { catalogueAdminUrl, imageUrl, isProductId, maxCatalogueStock } from "./review.mjs";
import reviewStyles from "./review.module.css";

export const metadata = { title: "Administration du catalogue · TESAMI" };

const messages = {
  saved: "Modification enregistrée.",
  draft: "Brouillon enregistré.",
  published: "Fiche publiée dans le catalogue.",
  invalid: "Vérifie les champs obligatoires et les éléments de validation de la fiche.",
  failed: "Enregistrement impossible. Vérifie notamment que la référence est unique.",
};

const stockMessages = {
  "stock-saved": "Stock commun enregistré.",
  "stock-invalid": "Saisis une quantité entière à partir de 0, ou laisse le champ vide.",
  "stock-error": "Enregistrement du stock impossible. Réessaie dans un instant.",
  "stock-conflict": "Le stock a changé depuis l’ouverture de la fiche. Vérifie la quantité affichée.",
};

function ProductCard({ item, selected, showStatus, params }) {
  const managedImage = catalogueVisualPath(item.id);
  const image = item.photo_url === catalogueVisualUrl(item.id) ? managedImage :
    imageUrl(item.photo_url)?.href ?? (item.draft_photo_path ? managedImage : null);

  return <li>
    <Link className={reviewStyles.productCard}
      href={catalogueAdminUrl({ ...params, product: item.id }) + "#fiche"}
      aria-current={selected ? "true" : undefined}>
      <div className={reviewStyles.cardPreview}>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" width={180} height={180} /> :
          <span>Sans visuel</span>}
      </div>
      <div className={reviewStyles.cardText}>
        <strong>{item.title}</strong>
        <span>{item.reference}{showStatus && (item.visible ? " · Publiée" : " · Brouillon")}</span>
        {item.stock_quantity !== null && <span>Stock commun · {item.stock_quantity}</span>}
      </div>
    </Link>
  </li>;
}

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const status = ["all", "published"].includes(params.status) ? params.status : "drafts";
  const access = await requireActiveUser(await createServerSupabase());
  if (access.status === 401) redirect("/login?" + new URLSearchParams({ next: catalogueAdminUrl({ status }) }));
  if (!access.ok || !access.profile.is_admin) redirect("/");
  const db = createAdminSupabase();
  const term = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const page = typeof params.page === "string" && /^[1-9][0-9]{0,4}$/.test(params.page) ? Number(params.page) : 1;
  const pageSize = 40;
  const filters = { status, q: term };
  const returnParams = { ...filters, page };
  const from = (page - 1) * pageSize;
  let list = db.from("public_catalogue_products").select("id,reference,title,visible,photo_url,draft_photo_path,stock_quantity", { count: "exact" })
    .order("reference").range(from, from + pageSize - 1);
  if (status !== "all") list = list.eq("visible", status === "published");
  if (term) {
    const pattern = term.replace(/[\\%_*]/g, "\\$&").replace(/["\\]/g, "\\$&");
    list = list.or(`reference.ilike."%${pattern}%",title.ilike."%${pattern}%"`);
  }
  const perfumeRef = typeof params.parfum === "string" ? params.parfum.trim().toUpperCase() : "";
  const [products, selected, promos, catalogue, perfume, ownCatalogue] = await Promise.all([
    list,
    isProductId(params.product) ? db.from("public_catalogue_products").select("*").eq("id", params.product).maybeSingle() : {},
    db.from("public_catalogue_promos").select("*").order("code").limit(50),
    typeof params.catalogue === "string" && hostUuid.test(params.catalogue)
      ? db.from("public_catalogues").select("id,enabled").eq("id", params.catalogue).maybeSingle() : {},
    /^[A-Z0-9-]{1,24}$/.test(perfumeRef) ? (await createServerSupabase()).from("expert_parfums_catalogue")
      .select("reference,nom,public_cible,tete,coeur,fond,source,source_page")
      .eq("publie", true).eq("reference", perfumeRef).maybeSingle() : {},
    db.from("public_catalogues").select("id").eq("owner_id", access.user.id).eq("enabled", true).maybeSingle(),
  ]);
  if (products.error || selected.error || promos.error || catalogue.error || perfume.error) throw new Error("Administration du catalogue indisponible");

  const source = perfume.data;
  const draft = source && {
    reference: source.reference,
    title: source.nom,
    category: "parfums",
    bottle: { homme: "noir", femme: "blanc", mixte: "mixte" }[source.public_cible],
    notes: [["Tête", source.tete], ["Cœur", source.coeur], ["Fond", source.fond]]
      .filter(([, notes]) => notes.length).map(([level, notes]) => level + " · " + notes.join(", ")).join("\n"),
    source_note: source.source + (source.source_page ? " · p. " + source.source_page : ""),
  };

  const editing = selected.data || params.nouveau === "yes" || perfumeRef;
  const product = selected.data ?? draft;

  return <main className={styles.page}>
    <Link href="/admin">← Administration</Link>
    <h1>Catalogue Chogan</h1>
    <div className={styles.orderActions}>
      {ownCatalogue.data && <Link href={cataloguePath(ownCatalogue.data.id) + "?apercu=1#produits"}>Aperçu de toutes les fiches</Link>}
      <Link href={ownCatalogue.data ? cataloguePath(ownCatalogue.data.id) + "#produits" : "/consultant/catalogue"}>
        {ownCatalogue.data ? "Ouvrir ma vitrine publique" : "Accéder à Mon catalogue"}
      </Link>
    </div>
    {Object.hasOwn(messages, params.result) && <p role="status">{messages[params.result]}</p>}
    <section className={styles.panel}>
      <h2>Produits</h2>
      <form action="/admin/catalogue" method="get" className={styles.form}>
        <label>État des fiches<select name="status" defaultValue={status}>
          <option value="drafts">Brouillons</option>
          <option value="published">Publiées</option>
          <option value="all">Toutes les fiches</option>
        </select></label>
        <label>Rechercher par nom ou référence<input name="q" defaultValue={term} maxLength={80} /></label>
        <button>Afficher</button>
      </form>
      <p>{products.count ?? 0} fiche{products.count === 1 ? "" : "s"}{status === "drafts" ? " en brouillon" : ""}</p>
      {products.data.length > 0 ? <ul className={reviewStyles.productGrid}>{products.data.map(item =>
        <ProductCard key={item.id} item={item} params={returnParams}
          selected={selected.data?.id === item.id} showStatus={status === "all"} />
      )}</ul> : <p>Aucune fiche pour cette recherche.</p>}
      <nav className={styles.orderActions} aria-label="Pages des fiches produit">
        {page > 1 && <Link href={catalogueAdminUrl({ ...filters, page: page - 1 })}>Page précédente</Link>}
        {page * pageSize < (products.count ?? 0) && <Link href={catalogueAdminUrl({ ...filters, page: page + 1 })}>Page suivante</Link>}
      </nav>
      <p><Link href={catalogueAdminUrl({ ...returnParams, nouveau: "yes" }) + "#fiche"}>Ajouter un produit</Link></p>
    </section>
    {editing && <section className={styles.panel} id="fiche">
      <h2>{selected.data ? selected.data.reference + " · " + selected.data.title : "Ajouter un produit"}</h2>
      {selected.data ? <p>{selected.data.visible ? "Publiée" : "Brouillon"}</p> : <form action="/admin/catalogue" method="get" className={styles.form}>
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="q" value={term} />
        <input type="hidden" name="page" value={page} />
        <label>Référence Expert Parfums<input name="parfum" defaultValue={perfumeRef} maxLength={24} required /></label>
        <button>Préremplir les notes officielles</button>
      </form>}
      {perfumeRef && !source && <p>Référence introuvable dans Expert Parfums.</p>}
      {selected.data && <div id="stock-commun">
        <h3>Stock commun</h3>
        {Object.hasOwn(stockMessages, params.result) && <p role="status">{stockMessages[params.result]}</p>}
        <form className={styles.form}
          action={saveCatalogueStock.bind(null, String(selected.data.id), selected.data.stock_quantity, returnParams)}>
          <label>Quantité en stock
            <input name="stock_quantity" type="number" min={0} max={maxCatalogueStock} step={1}
              defaultValue={selected.data.stock_quantity ?? ""} aria-describedby="stock-commun-aide" />
          </label>
          <p id="stock-commun-aide">Saisis 0 pour signaler une rupture. Un champ vide utilise la disponibilité de la fiche.
            Mets à jour la quantité après avoir traité les commandes.</p>
          <div className={styles.orderActions}><button type="submit">Enregistrer le stock</button></div>
        </form>
      </div>}
      <ProductForm key={selected.data ? selected.data.id + "/" + selected.data.visible : (source?.reference || "new")}
        product={product} returnParams={returnParams} />
    </section>}
    <section className={styles.panel}>
      <h2>Codes promo généraux</h2>
      <ul>{promos.data.map(promo => <li key={promo.code}>{promo.code} · {promo.discount_bp / 100} % · {promo.active ? "Actif" : "Inactif"}</li>)}</ul>
      <form action={savePromo} className={styles.form}>
        <label>Code à créer ou modifier<input name="code" minLength={3} maxLength={30} required /></label>
        <label>Remise (%)<input name="discount" type="number" min=".01" max="100" step=".01" required /></label>
        <label><input name="active" type="checkbox" /> Actif</label>
        <button>Enregistrer le code</button>
      </form>
    </section>
    <section className={styles.panel}>
      <h2>Accès public d’un consultant</h2>
      <form className={styles.form}>
        <label>Identifiant public du catalogue<input name="catalogue" defaultValue={typeof params.catalogue === "string" ? params.catalogue : ""} required /></label>
        <button>Rechercher</button>
      </form>
      {params.catalogue && !catalogue.data && <p>Catalogue introuvable.</p>}
      {catalogue.data && <form action={toggleCatalogue} className={styles.form}>
        <input type="hidden" name="catalogue" value={catalogue.data.id} />
        <input type="hidden" name="enabled" value={catalogue.data.enabled ? "no" : "yes"} />
        <p>{catalogue.data.enabled ? "Catalogue actif" : "Catalogue désactivé"}</p>
        <button>{catalogue.data.enabled ? "Désactiver le catalogue" : "Réactiver le catalogue"}</button>
      </form>}
    </section>
  </main>;
}
