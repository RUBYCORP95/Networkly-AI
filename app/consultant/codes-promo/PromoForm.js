"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import styles from "../consultant.module.css";
import { createCataloguePromo } from "./actions";

function ProductField({ label, name, products, required = false, hint }) {
  return <label>{label}
    <select name={name} required={required} defaultValue="">
      <option value="">{hint}</option>
      {products.map(product => <option key={product.id} value={product.id}>
        {[product.reference, product.title, product.format].filter(Boolean).join(" · ")}
      </option>)}
    </select>
  </label>;
}

function CreateButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? "Création…" : "Créer le code promo"}</button>;
}

export default function PromoForm({ products }) {
  const [type, setType] = useState("discount");
  return <form className={styles.form} action={createCataloguePromo}>
    <label>Code à communiquer<input name="code" minLength={3} maxLength={30} autoComplete="off"
      autoCapitalize="characters" spellCheck={false} placeholder="Ex. BIENVENUE10" required /></label>
    <label>Type d’offre<select name="type" value={type} onChange={event => setType(event.target.value)}>
      <option value="discount">Remise en pourcentage</option>
      <option value="gift">Produit offert</option>
    </select></label>
    <label>Minimum d’achat (€) hors livraison<input name="min_subtotal" type="number" min="0" max="999999.99"
      step="0.01" placeholder="Facultatif" /></label>
    {type === "discount" ? <>
      <label>Remise (%)<input name="discount_percent" type="number" min="0.01" max="100" step="0.01" required /></label>
      <ProductField key="discount" label="Appliquer la remise à" name="product_id" products={products} hint="Tous les produits du panier" />
    </> : <>
      <ProductField key="gift" label="Produit offert" name="product_id" products={products} required hint="Choisir le cadeau" />
      <ProductField label="Produit à acheter" name="qualifying_product_id" products={products} hint="Facultatif" />
    </>}
    <CreateButton />
  </form>;
}
