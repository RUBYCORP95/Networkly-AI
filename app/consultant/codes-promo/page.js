import Link from "next/link";
import { formatEuros } from "../../../lib/crm/money.mjs";
import { discountLabel } from "../../../lib/crm/order-pricing.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import { setCataloguePromoActive } from "./actions";
import PromoForm from "./PromoForm";

export const metadata = { title: "Codes promo · TESAMI" };

const messages = {
  saved: "Code promo créé et activé.",
  enabled: "Code promo réactivé.",
  disabled: "Code promo désactivé.",
  invalid: "Vérifie le code et les conditions de l’offre.",
  product: "Un des produits sélectionnés est indisponible.",
  duplicate: "Ce code existe déjà dans ton catalogue.",
  error: "La modification n’a pas pu être enregistrée. Réessaie dans un instant.",
};

async function loadProducts() {
  const db = createAdminSupabase();
  const products = [];
  const batchSize = 500;
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await db.from("public_catalogue_products").select("id,reference,title,format,available:stock_available")
      .eq("visible", true).eq("verified", true).order("title").order("id").range(offset, offset + batchSize - 1);
    if (error) return null;
    products.push(...data);
    if (data.length < batchSize) return products;
  }
}

export default async function Page({ searchParams }) {
  const db = await createServerSupabase();
  const { result } = await searchParams;
  const [{ data: promos, error }, products] = await Promise.all([
    db.from("crm_catalogue_promos").select("code,discount_bp,min_subtotal_cents,active,product_id,qualifying_product_id").order("code"),
    loadProducts(),
  ]);
  const names = new Map((products ?? []).map(product => [String(product.id), product.title]));
  const productName = id => names.get(String(id)) ?? "Produit indisponible";

  return <main className={`${styles.page} ${styles.crmPage}`}>
    <Link className={styles.crmAction} href="/consultant">← Espace Consultant</Link>
    <h1>Codes promo</h1>
    <p>Partage le code avec tes clients. Ils le saisissent dans le panier sur le lien permanent de ton catalogue.</p>
    {Object.hasOwn(messages, result) && <p className={styles.notice} role="status">{messages[result]}</p>}
    {result === "catalogue" && <p className={styles.notice} role="status">
      <Link href="/consultant/catalogue">Crée ton catalogue public</Link> pour y ajouter des codes promo.
    </p>}
    <section className={styles.panel}>
      <h2>Créer un code</h2>
      {products ? <PromoForm products={products.filter(product => product.available)} /> :
        <p role="alert">Les produits du catalogue sont temporairement indisponibles.</p>}
    </section>
    <section className={styles.panel}>
      <h2>Tes codes</h2>
      {error ? <p role="alert">Les codes promo sont temporairement indisponibles.</p> :
        promos.length ? <ul className={styles.trips}>{promos.map(promo => <li key={promo.code}>
          <strong>{promo.code}</strong> · {promo.discount_bp === null ? productName(promo.product_id) + " offert" :
            discountLabel({ type: "percent", amount: promo.discount_bp }) +
              (promo.product_id ? " sur " + productName(promo.product_id) : " sur le panier")}
          {promo.min_subtotal_cents > 0 && " dès " + formatEuros(promo.min_subtotal_cents) + " d’achat"}
          {promo.qualifying_product_id && " avec l’achat de " + productName(promo.qualifying_product_id)}
          {" · "}{promo.active ? "Actif" : "Inactif"}
          <form action={setCataloguePromoActive}>
            <input type="hidden" name="code" value={promo.code} />
            <input type="hidden" name="active" value={String(!promo.active)} />
            <button type="submit">{promo.active ? "Désactiver" : "Réactiver"} {promo.code}</button>
          </form>
        </li>)}</ul> : <p>Aucun code promo créé.</p>}
    </section>
  </main>;
}
