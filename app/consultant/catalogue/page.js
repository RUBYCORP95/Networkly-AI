import Link from "next/link";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { parisDate } from "../../../lib/crm/dates.mjs";
import { hostLinkActive } from "../../../lib/crm/hosts.mjs";
import { catalogueContact, defaultCatalogueName, maxCatalogueNameLength } from "../../../lib/public-catalogue/model.mjs";
import { inspirationsPath } from "../../../lib/public-catalogue/inspirations";
import { cataloguePath } from "../../../lib/public-catalogue/server";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import styles from "../consultant.module.css";
import { configureCatalogue, configureInspirationPassword } from "./actions";
import ShareCatalogue from "./ShareCatalogue";

export const metadata = { title: "Mon catalogue · TESAMI" };

const messages = {
  saved: "Catalogue enregistré.",
  seller: "Renseigne tes coordonnées professionnelles.",
  invalid: "Vérifie le montant de la livraison.",
  name: "Le nom doit tenir sur une ligne et comporter au maximum 40 caractères.",
  contact: "Vérifie le format de l’adresse e-mail et du numéro de téléphone.",
  "inspiration-password": "Saisis le même mot de passe dans les deux champs (12 à 128 caractères).",
  "inspiration-saved": "Mot de passe enregistré. Tu peux le transmettre à tes invités.",
  failed: "Le catalogue n’a pas pu être enregistré.",
};

function CatalogueNameField({ name }) {
  return <>
    <label>Nom affiché
      <input name="catalogue_name" type="text" maxLength={maxCatalogueNameLength} placeholder={defaultCatalogueName}
        aria-describedby="catalogue-name-hint" defaultValue={name === defaultCatalogueName ? "" : name} />
    </label>
    <small id="catalogue-name-hint">Laisse ce champ vide pour afficher TESAMI.</small>
  </>;
}

export default async function Page({ searchParams }) {
  const client = await createServerSupabase();
  const access = await requireConsultant(client);
  if (!access.ok) redirect("/");
  const db = createAdminSupabase();
  const owner = access.user.id;
  const since = new Date(Date.now() - 29 * 86400000);
  const [catalogue, seller, hosts, counts] = await Promise.all([
    db.from("public_catalogues").select("id,enabled,name,shipping_cents,contact_business,contact_email,contact_phone").eq("owner_id", owner).maybeSingle(),
    client.from("crm_seller_profiles").select("business,email,phone").eq("owner_id", owner).maybeSingle(),
    client.from("crm_host_sessions").select("order_token,host_name,kind,status,starts_on,ends_on")
      .eq("owner_id", owner).eq("status", "active").order("starts_on", { ascending: false }),
    db.from("public_catalogue_daily").select("visits,orders").eq("owner_id", owner).gte("day", parisDate(since)),
  ]);
  if (catalogue.error || seller.error || hosts.error || counts.error) throw new Error("Catalogue indisponible");

  const config = catalogue.data;
  const privateAccess = config
    ? await db.from("catalogue_inspiration_access").select("catalogue_id").eq("catalogue_id", config.id).maybeSingle()
    : { data: null };
  const privateAccessUnavailable = Boolean(privateAccess.error);
  if (privateAccess.error && !["42P01", "PGRST205"].includes(privateAccess.error.code)) {
    throw new Error("Accès au catalogue privé indisponible");
  }
  const contact = config && seller.data ? catalogueContact(config, seller.data) : null;
  const result = (await searchParams).result;
  const activeHosts = hosts.data.filter(host => hostLinkActive(host, parisDate()));
  const previewHost = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  const origin = process.env.VERCEL_ENV === "preview" && previewHost ? "https://" + previewHost :
    process.env.VERCEL_ENV === "production" ? "https://app.tesami.fr" :
      process.env.NEXT_PUBLIC_APP_URL || "https://app.tesami.fr";
  const totals = counts.data.reduce((sum, row) => ({ visits: sum.visits + row.visits, orders: sum.orders + row.orders }),
    { visits: 0, orders: 0 });

  return <main className={styles.page}>
    <Link href="/consultant">← Espace consultant</Link>
    <h1>Mon catalogue</h1>
    {access.profile.is_admin && <p><Link href="/admin/catalogue?status=drafts">Voir les brouillons du catalogue</Link></p>}
    {Object.hasOwn(messages, result) && <p role="status">{messages[result]}</p>}
    {!seller.data && <p><Link href="/consultant/clients?view=settings">Renseigne tes coordonnées professionnelles</Link> pour ouvrir ton catalogue.</p>}
    {!config && seller.data && <form action={configureCatalogue} className={styles.form}>
      <input type="hidden" name="initialize" value="yes" />
      <CatalogueNameField />
      <button>Créer mon catalogue public</button>
    </form>}
    {config && <>
      <nav className={styles.orderActions} aria-label="Accès aux catalogues">
        {config.enabled && <Link className={styles.crmAction} href={cataloguePath(config.id)}>Ouvrir mon catalogue public</Link>}
        <a className={styles.crmAction} href="#catalogue-prive">Gérer l’accès au catalogue privé</a>
      </nav>
      <section className={styles.panel}>
        <h2>Nom du catalogue</h2>
        <form action={configureCatalogue} className={styles.form}>
          <CatalogueNameField name={config.name} />
          <button>Enregistrer le nom</button>
        </form>
      </section>
      {contact && <section className={styles.panel}>
        <h2>Coordonnées publiques</h2>
        <form action={configureCatalogue} className={styles.form}>
          <label>Adresse e-mail
            <input name="contact_email" type="email" autoComplete="email" maxLength={254} defaultValue={contact.email} required />
          </label>
          <label>Numéro de téléphone (facultatif)
            <input name="contact_phone" type="tel" autoComplete="tel" maxLength={40} defaultValue={contact.phone} />
          </label>
          <label>Nom de société (facultatif)
            <input name="contact_business" type="text" autoComplete="organization" maxLength={120} defaultValue={contact.business} />
          </label>
          <button>Enregistrer les coordonnées</button>
        </form>
      </section>}
      <section className={styles.panel}>
        <h2>Lien permanent</h2>
        {!config.enabled && <p>Ce catalogue a été désactivé par l’administration.</p>}
        <ShareCatalogue url={new URL(cataloguePath(config.id), origin).href} />
      </section>
      <section id="catalogue-prive" className={styles.panel}>
        <h2>Catalogue privé des inspirations</h2>
        {privateAccessUnavailable ? <p>La configuration du catalogue privé est momentanément indisponible.</p> : <>
        <p>Choisis un mot de passe, puis communique-le aux personnes que tu souhaites inviter.</p>
        <form action={configureInspirationPassword} className={styles.form}>
          <label>{privateAccess.data ? "Nouveau mot de passe" : "Mot de passe"}
            <input name="inspiration_password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          </label>
          <label>Confirmer le mot de passe
            <input name="inspiration_confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          </label>
          <button>{privateAccess.data ? "Remplacer le mot de passe" : "Créer un mot de passe"}</button>
        </form>
        {privateAccess.data && <>
          <p>Changer le mot de passe ferme les accès déjà ouverts.</p>
          <ShareCatalogue url={new URL(inspirationsPath(config.id), origin).href} />
        </>}
        </>}
      </section>
      <section className={styles.panel}>
        <h2>Livraison à domicile</h2>
        <form action={configureCatalogue} className={styles.form}>
          <label>Frais de livraison (€)<input name="shipping" type="number" min="0" max="999999.99" step=".01"
            defaultValue={(config.shipping_cents / 100).toFixed(2)} required /></label>
          <button>Enregistrer les frais de livraison</button>
        </form>
      </section>
      <section className={styles.panel}>
        <h2>Réunions et mallettes actives</h2>
        {activeHosts.length ? <ul>{activeHosts.map(host => {
          const url = new URL(cataloguePath(config.id, host.order_token), origin).href;
          const label = (host.kind === "meeting" ? "Réunion" : "Mallette") + " · " + host.host_name;
          return <li key={host.order_token}><a href={url}>{label}</a>{" · "}
            <a href={"https://wa.me/?text=" + encodeURIComponent(label + " : " + url)} target="_blank" rel="noopener noreferrer">Partager sur WhatsApp</a></li>;
        })}</ul> : <p>Aucune session active. <Link href="/consultant/hotes">Gérer mes sessions</Link></p>}
      </section>
      <section className={styles.panel}>
        <h2>30 derniers jours</h2>
        <p>{totals.visits} visites · {totals.orders} commandes transmises</p>
      </section>
    </>}
  </main>;
}
