"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { categories } from "../../../lib/public-catalogue/model.mjs";
import { catalogueVisualPath, catalogueVisualUrl } from "../../../lib/public-catalogue/visuals.mjs";
import styles from "../../consultant/consultant.module.css";
import reviewStyles from "./review.module.css";
import { saveProduct } from "./actions";
import { catalogueAdminUrl, importedPhoto, publicationRequirements } from "./review.mjs";

export default function ProductForm({ product, returnParams }) {
  const router = useRouter();
  const [fields, setFields] = useState({
    category: product?.category ?? "parfums",
    bottle: product?.bottle ?? "",
    notes: product?.notes ?? "",
    photo_url: product?.photo_url ?? "",
    source_note: product?.source_note ?? "",
  });
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const source = importedPhoto(product?.source_note);
  const generated = product?.id && product.draft_photo_path ? catalogueVisualPath(product.id) : "";
  const missing = publicationRequirements({
    ...fields, notes: fields.notes.trim(), source_note: fields.source_note.trim(),
  });

  function update(event) {
    const { name, value } = event.currentTarget;
    setFields(current => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    setErrors([]);
    setBusy(true);
    try {
      const saved = await saveProduct(form);
      if (saved.errors) {
        setErrors(saved.errors);
        return;
      }
      router.replace(catalogueAdminUrl({ ...returnParams, product: saved.id, result: saved.result }) + "#fiche");
      router.refresh();
    } catch {
      setErrors(["L’enregistrement a échoué. Réessaie dans un instant."]);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className={reviewStyles.form}>
    <input type="hidden" name="id" value={product?.id ?? ""} />
    {missing.length > 0 && <div>
      <p><strong>À compléter avant publication</strong></p>
      <ul>{missing.map(message => <li key={message}>{message}</li>)}</ul>
    </div>}
    <label>Référence Chogan<input name="reference" defaultValue={product?.reference} maxLength={80} required /></label>
    <label>Nom public<input name="title" defaultValue={product?.title} maxLength={180} required /></label>
    <label>Catégorie<select name="category" value={fields.category} onChange={update}>
      {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    <label>Format<input name="format" defaultValue={product?.format} maxLength={80} /></label>
    <label>Prix TTC (€)<input name="price" type="number" step=".01" min="0" max="999999.99"
      defaultValue={product?.unit_cents == null ? undefined : (product.unit_cents / 100).toFixed(2)} required /></label>
    <label>Description (facultative)<textarea name="description" defaultValue={product?.description} maxLength={3000} /></label>
    {fields.category === "parfums" && <>
      <label>Flacon Olfazeta<select name="bottle" value={fields.bottle} onChange={update}>
        <option value="">Sélectionner le flacon</option><option value="noir">Homme · noir</option>
        <option value="blanc">Femme · blanc</option><option value="mixte">Mixte · flacon de référence</option>
      </select></label>
    </>}
    <label>{fields.category === "parfums" ? "Notes olfactives officielles" : "Notes olfactives (facultatif)"}
      <textarea name="notes" value={fields.notes} onChange={update} maxLength={1000} />
    </label>
    {generated && <div>
      <strong>Proposition de visuel</strong>
      <img src={generated} alt={"Proposition de visuel pour " + product.title} loading="lazy"
        width="360" height="360" className={reviewStyles.photo} />
      <button type="button" onClick={() => setFields(current => ({ ...current, photo_url: catalogueVisualUrl(product.id) }))}>
        Utiliser cette proposition
      </button>
    </div>}
    {source && <details>
      <summary>Voir le visuel source</summary>
      <img src={source} alt={"Visuel source de " + product.title} loading="lazy" referrerPolicy="no-referrer"
        width="300" className={reviewStyles.photo} />
      <button type="button" onClick={() => setFields(current => ({ ...current, photo_url: source }))}>
        Reprendre l’adresse du visuel source
      </button>
    </details>}
    <label>URL HTTPS du visuel final<input name="photo_url" type="url" value={fields.photo_url} onChange={update} maxLength={1000} /></label>
    <label>Texte alternatif de l’image<input name="photo_alt" defaultValue={product?.photo_alt} maxLength={200} /></label>
    <label>Sources et droits d’utilisation (interne)<textarea name="source_note" value={fields.source_note} onChange={update} maxLength={1000} /></label>
    <label className={reviewStyles.check}><input type="checkbox" name="available" defaultChecked={product?.available} /> Disponible à la commande</label>
    <label className={reviewStyles.check}><input type="checkbox" name="verified" /> J’ai vérifié la référence, le prix, le visuel et ses droits d’utilisation, ainsi que les informations publiées.</label>
    {errors.length > 0 && <div role="alert">
      <strong>La fiche n’a pas été enregistrée.</strong>
      <ul>{errors.map(message => <li key={message}>{message}</li>)}</ul>
    </div>}
    <div className={styles.orderActions}>
      <button type="submit" name="operation" value="draft" disabled={busy}>
        {product?.visible ? "Enregistrer et retirer de la vitrine" : "Enregistrer le brouillon"}
      </button>
      <button type="submit" name="operation" value="publish" disabled={busy}>{busy ? "En cours…" : "Valider et publier"}</button>
    </div>
  </form>;
}
