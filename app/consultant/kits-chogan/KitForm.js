"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { publish } from "./actions";
import { maxPhoto, path } from "./model.mjs";
import css from "./kits.module.css";

async function compress(file) {
  if (!file || file.size > 15 * 1024 * 1024) throw new Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  for (const quality of [0.85, 0.65, 0.45]) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= maxPhoto) return blob;
  }
  throw new Error();
}

export default function KitForm({ email }) {
  const router = useRouter();
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choose(event) {
    const file = event.target.files[0];
    setError("");
    setPhoto(null);
    setPreview("");
    if (!file) return;
    setBusy(true);
    try {
      const blob = await compress(file);
      setPhoto(blob);
      const reader = new FileReader();
      reader.onload = () => setPreview(reader.result);
      reader.readAsDataURL(blob);
    } catch {
      setError("Choisis un fichier JPG, PNG ou WebP lisible de 15 Mo maximum.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !photo) return;
    const form = new FormData(event.currentTarget);
    form.set("photo", photo, "kit.jpg");
    setBusy(true);
    setError("");
    try {
      const message = await publish(form);
      if (message) {
        setError(message);
        setBusy(false);
      } else {
        router.replace(path + "?result=published");
      }
    } catch {
      setError("Vérifie tes annonces avant de réessayer la publication.");
      setBusy(false);
    }
  }

  return <form className={css.editor} onSubmit={submit}>
    <h2>Vendre mon kit</h2>
    <label className={css.upload}>
      {preview ? <img src={preview} alt="Aperçu de la photo du kit" /> : <Camera size={32} />}
      Photo du kit · JPG, PNG ou WebP, 15 Mo maximum
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={choose} required />
    </label>
    <label>Titre de l’annonce<input name="title" placeholder="Kit parfums Chogan avec mallette" maxLength={90} required /></label>
    <label>Description<textarea name="description" rows={5} placeholder="Décris son contenu, son état et les modalités de remise." maxLength={2000} required /></label>
    <div className={css.pair}>
      <label>Prix en euros<input name="price" inputMode="decimal" placeholder="85,00" maxLength={8} required /></label>
      <label>Ville<input name="city" autoComplete="address-level2" placeholder="Lyon" maxLength={80} required /></label>
    </div>
    <label className={css.consent}><input type="checkbox" name="consent" required /> J’accepte que les consultants puissent me contacter à {email} pour cette annonce.</label>
    {error && <p role="alert">{error}</p>}
    <button className={css.primary} disabled={busy || !photo}>{busy ? "Traitement en cours…" : "Publier mon annonce"}</button>
  </form>;
}
