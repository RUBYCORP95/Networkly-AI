import { createHash } from "node:crypto";
import Link from "next/link";
import { configuredMethods } from "../../../lib/crm/payment-links.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import PaymentLinksForm from "./PaymentLinksForm";

export const metadata = { title: "Moyens de paiement · TESAMI" };

export default async function PaymentMethodsPage({ searchParams }) {
  const { result } = await searchParams;
  const db = await createServerSupabase();
  const { data, error } = await db.from("crm_seller_profiles").select("payment_links").maybeSingle();
  const messages = { saved: "Moyens de paiement enregistrés.", error: "L’enregistrement a échoué.",
    invalid: "Vérifie les noms, les liens HTTPS et les instructions.",
    conflict: "La configuration a changé dans une autre session. Vérifie la liste avant de la modifier." };
  return <main className={`${styles.page} ${styles.crmPage}`}>
    <Link className={styles.crmAction} href="/consultant">← Espace Consultant</Link>
    <h1>Moyens de paiement</h1>
    {Object.hasOwn(messages, result) && <p className={styles.notice} role="status">{messages[result]}</p>}
    {error ? <p role="alert">Les moyens de paiement sont temporairement indisponibles.</p> :
      data ? <PaymentLinksForm key={JSON.stringify(data.payment_links)} methods={configuredMethods(data.payment_links)}
        revision={createHash("sha256").update(JSON.stringify(data.payment_links)).digest("hex")} /> :
        <p><Link href="/consultant/clients?view=settings">Enregistre tes coordonnées professionnelles</Link> pour configurer tes moyens de paiement.</p>}
  </main>;
}
