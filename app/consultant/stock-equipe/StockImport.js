"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../consultant.module.css";

const reasons = {
  unknown: "Référence inconnue dans le catalogue vérifié",
  catalogue: "Plusieurs produits du catalogue ont cette référence",
  ambiguous: "Plusieurs produits de ton stock ont cette référence",
  title: "Nom du catalogue absent ou trop long",
  reference: "Référence absente ou invalide",
  quantity: "Quantité attendue entre 0 et 9 999 999, sans décimales",
  duplicate: "Doublon, première ligne valide conservée",
};

export default function StockImport() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    setReport(null);
    setFailed(false);
    try {
      const response = await fetch(form.action, {
        method: "POST", body: new FormData(form), headers: { Accept: "application/json" },
      });
      if (response.redirected) {
        window.location.assign(response.url);
        return;
      }
      if (!response.ok) throw new Error("Import");
      const data = await response.json();
      setReport(data);
      form.reset();
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return <>
    <form onSubmit={submit} className={styles.form} action="/consultant/stock-equipe/excel" method="post" encType="multipart/form-data">
      <label>Fichier Excel ou Numbers (.xlsx, .numbers)<input type="file" name="file" accept=".numbers,application/vnd.apple.numbers,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required /></label>
      <div className={styles.orderActions}><button disabled={pending} type="submit">{pending ? "Import en cours…" : "Importer le fichier"}</button></div>
    </form>
    {failed && <p role="alert">Impossible de confirmer le résultat. Vérifie ton stock avant de réessayer.</p>}
    {report && <div className={styles.notice}>
      <p role="status">{report.added} ajoutées, {report.changed} mises à jour, {report.unchanged} inchangées, {report.skipped.length} ignorées.</p>
      {report.skipped.length > 0 && <>
        <strong>Corrige les lignes ignorées avant de les réimporter.</strong>
        <ul style={{ maxHeight: "18rem", overflow: "auto", overflowWrap: "anywhere" }}>
          {report.skipped.map(({ line, reference, reason }) =>
            <li key={line}>Ligne {line}{reference && <> · {reference}</>} — {reasons[reason]}</li>
          )}
        </ul>
      </>}
    </div>}
  </>;
}
