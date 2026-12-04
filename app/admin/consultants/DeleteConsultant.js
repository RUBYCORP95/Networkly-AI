"use client";

import { useId, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import styles from "./deletion.module.css";

const formatDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

export default function DeleteConsultant({ id, fromDetail = false, retry = false }) {
  const dialog = useRef(null);
  const heading = useId();
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [sheetReviewed, setSheetReviewed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function open() {
    setPreview(null);
    setConfirmation("");
    setReason("");
    setSheetReviewed(false);
    setError("");
    setLoading(true);
    dialog.current.showModal();
    try {
      const response = await fetch("/api/admin/consultant-deletion?id=" + encodeURIComponent(id));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setPreview(data);
    } catch (failure) {
      setError(failure.message || "Impossible de charger le compte.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting || !preview || confirmation !== "SUPPRIMER") return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/admin/consultant-deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: preview.id, email: preview.email, confirmation, reason, sheetReviewed }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      dialog.current.close();
      if (fromDetail) window.location.assign("/admin/consultants/deleted");
      else window.location.reload();
    } catch (failure) {
      setError(failure.message || "La suppression a échoué.");
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    <button className={styles.danger} type="button" onClick={open} disabled={loading}>
      <Trash2 size={16} aria-hidden="true" />
      {retry ? "Reprendre la suppression" : "Supprimer le consultant"}
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={heading}
      onCancel={event => { if (submitting) event.preventDefault(); }}>
      <h2 id={heading}>Supprimer le consultant</h2>
      <form className={styles.form} onSubmit={submit}>
        {loading && <p role="status">Vérification du compte…</p>}
        {preview && <>
          <dl className={styles.summary}>
            <div><dt>Nom et prénom</dt><dd>{preview.name}</dd></div>
            <div><dt>Adresse e-mail</dt><dd>{preview.email}</dd></div>
            <div><dt>Date d’inscription</dt><dd>{formatDate.format(new Date(preview.createdAt))}</dd></div>
            <div><dt>Statut du compte</dt><dd>{preview.status}</dd></div>
            <div><dt>Clients enregistrés</dt><dd>{preview.clients}</dd></div>
            <div><dt>Commandes</dt><dd>{preview.orders}</dd></div>
            <div><dt>Factures</dt><dd>{preview.invoices}</dd></div>
            <div><dt>Abonnement</dt><dd>{preview.subscription || "Aucun"}</dd></div>
          </dl>
          <p>Vous êtes sur le point de supprimer définitivement ce consultant. Il ne pourra plus accéder à TESAMI. Les documents soumis à une obligation légale de conservation seront archivés. Cette action est irréversible.</p>
          <label>Saisissez <strong>SUPPRIMER</strong> pour confirmer
            <input value={confirmation} onChange={event => setConfirmation(event.target.value)}
              autoComplete="off" spellCheck={false} disabled={submitting} />
          </label>
          {preview.sheetReviewRequired && <label className={styles.reviewCheck}>
            <input type="checkbox" checked={sheetReviewed} onChange={event => setSheetReviewed(event.target.checked)}
              disabled={submitting} />
            J’ai vérifié l’appartenance des anciennes lignes dans Google Sheets et retiré celles de ce compte.
          </label>}
          {!retry && <label>Motif facultatif
            <textarea maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={submitting} />
          </label>}
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" autoFocus disabled={submitting} onClick={() => dialog.current.close()}>Annuler</button>
          <button type="submit" className={styles.danger} disabled={!preview || confirmation !== "SUPPRIMER" || submitting}>
            {submitting ? "Traitement en cours…" : "Confirmer la suppression"}
          </button>
        </div>
      </form>
    </dialog>
  </>;
}
