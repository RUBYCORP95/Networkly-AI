import Link from "next/link";
import { deliveryModes } from "../../../lib/crm/delivery-modes.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import DeliveryModesForm from "./DeliveryModesForm";

export const metadata = { title: "Modes de livraison · TESAMI" };

export default async function DeliveryPage({ searchParams }) {
  const { result } = await searchParams;
  const db = await createServerSupabase();
  const { data, error } = await db.from("crm_seller_profiles").select("delivery_modes").maybeSingle();
  const notices = { saved: "Modes de livraison enregistrés.", error: "L’enregistrement a échoué.",
    invalid: "Vérifie les libellés et les frais de livraison.", conflict: "La configuration a changé. Vérifie les modes et réessaie." };
  return <main className={`${styles.page} ${styles.crmPage}`}>
    <Link className={styles.crmAction} href="/consultant">← Espace Consultant</Link>
    <h1>Modes de livraison</h1>
    {Object.hasOwn(notices, result) && <p className={styles.notice} role="status">{notices[result]}</p>}
    {error ? <p role="alert">Les modes de livraison sont temporairement indisponibles.</p> :
      data ? <DeliveryModesForm key={JSON.stringify(data.delivery_modes)}
        modes={deliveryModes(data.delivery_modes)} revision={JSON.stringify(data.delivery_modes)} /> : <p><Link href="/consultant/clients?view=settings">Enregistre tes coordonnées professionnelles</Link> pour configurer tes modes de livraison.</p>}
  </main>;
}
