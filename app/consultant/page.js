import Notifications from "./Notifications";
import Link from "next/link";
import { Boxes, Briefcase, ChartNoAxesCombined, CalendarDays, CreditCard, FileText, Gift, GraduationCap, MapPin, Sparkles, Tag, Truck, Users } from "lucide-react";
import { createServerSupabase } from "../../lib/supabase/server";
import styles from "./consultant.module.css";

export const metadata = { title: "Espace Consultant · TESAMI" };

const sections = [
  { title: "Clients", links: [
    ["/consultant/publication", "Publication du jour", "Personnalise ta légende et ton visuel pour les réseaux sociaux.", Sparkles],
    ["/consultant/catalogue", "Mon catalogue", "Partage ton catalogue Chogan et suis ses commandes.", Gift],
    ["/consultant/codes-promo", "Codes promo", "Crée des offres pour ton catalogue public.", Tag],
    ["/consultant/clients", "Mes clients et rappels", "Gère tes fiches, anniversaires et relances.", Users],
    ["/consultant/factures", "Toutes mes factures", "Importe, classe et exporte tes factures.", FileText],
    ["/consultant/analytique", "Analytique & Finances", "Suis tes ventes, tes dépenses et tes commissions Chogan.", ChartNoAxesCombined],
  ] },
  { title: "Paiements et livraison", links: [
    ["/consultant/moyens-de-paiement", "Moyens de paiement", "Configure les moyens de paiement proposés à tes clients.", CreditCard],
    ["/consultant/modes-de-livraison", "Modes de livraison", "Configure les modes et les frais proposés sur tes bons.", Truck],
  ] },
  { title: "Hôte / Hôtesse", links: [
    ["/consultant/hotes", "Hôte / Hôtesse", "Gère les réunions et mallettes, les commandes et les cadeaux.", Users],
  ] },
  { title: "Équipe", links: [
    ["/consultant/stock-equipe", "Stock d’équipe", "Renseigne ton stock et demande un produit à un autre consultant.", Boxes],
  ] },
  { title: "Prospection", links: [
    ["/consultant/recrutement", "Recrutement intelligent", "Crée et suis des simulations personnalisées pour tes prospects.", Sparkles],
    ["/leadfactory", "Trouver des clients", "Recherche des clients CHOGAN et des prospects professionnels.", Users],
    ["/consultant/rendez-vous", "Calendrier des rendez-vous", "Planifie tes échanges avec tes prospects.", CalendarDays],
  ] },
  { title: "Merch", links: [
    ["/consultant/merch", "Objets personnalisables", "Découvre les vêtements et accessoires à personnaliser avec ton logo ou ton prénom.", Gift],
  ] },
  { title: "Ressources", links: [
    ["/documents", "Documents", "Consulte les documents partagés par ton équipe.", FileText],
    ["/formations", "Formations", "Retrouve les vidéos et les replays par thème.", GraduationCap],
  ] },
  { title: "Mon secteur", links: [
    ["/secteur", "Déclarer mon secteur", "Enregistre les villes dans lesquelles tu exerces.", MapPin],
  ] },
  { title: "Outils", links: [
    ["/consultant/mallettes", "Mallettes voyageuses", "Planifie les déplacements et vérifie les disponibilités.", Briefcase],
    ["/expert-parfums", "Expert Parfums", "Explore les notes et trouve des parfums à recommander.", Sparkles],
  ] },
];

export default async function ConsultantPage() {
  const { data: recruitmentAccess } = await (await createServerSupabase()).rpc("can_use_recruitment");
  return (
    <main className={styles.page}>
      <Link href="/">← Tableau de bord</Link>
      <h1>Espace Consultant</h1>
      <Notifications />
      {sections.map(section => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <div className={styles.cards}>
            {section.links.filter(([href]) => href !== "/consultant/recrutement" || recruitmentAccess).map(([href, title, description, Icon]) => (
              <Link className={styles.card} href={href} key={href}>
                <Icon size={22} aria-hidden="true" />
                <strong>{title}</strong>
                <span>{description}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
