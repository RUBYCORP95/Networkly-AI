import Link from "next/link";
import { notFound } from "next/navigation";
import { cataloguePath } from "../../../../lib/public-catalogue/server";
import { inspirationAccess, inspirationBucket, inspirationReference } from "../../../../lib/public-catalogue/inspirations";
import { lockInspirations, unlockInspirations } from "./actions";
import InspirationCards from "./InspirationCards";
import styles from "./inspirations.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Catalogue privé des inspirations · TESAMI",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const access = await inspirationAccess(id);
  if (!access) notFound();
  const { result } = await searchParams;
  const unlock = unlockInspirations.bind(null, id);
  const lock = lockInspirations.bind(null, id);
  const { catalogue } = access;
  const contact = <a href={"mailto:" + encodeURIComponent(catalogue.contact.email) +
    "?subject=" + encodeURIComponent("Accès au catalogue privé des inspirations")}>Demander le mot de passe à {catalogue.seller.name}</a>;

  let items;
  if (access.unlocked) {
    const { data, error } = await catalogue.db.storage.from(inspirationBucket).download("catalogue.json");
    if (!error) {
      items = (await data.json()).filter(item => typeof item.ref === "string" && inspirationReference.test(item.ref) &&
        typeof item.name === "string" && typeof item.brand === "string");
    }
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <Link href={cataloguePath(id)}>← {catalogue.name}</Link>
      {access.unlocked && <form action={lock}><button>Verrouiller le catalogue</button></form>}
    </header>
    <p className={styles.eyebrow}>Collection privée · TESAMI</p>
    <h1>Le catalogue <em>des inspirations.</em></h1>
    {access.unlocked ? (
      items ? <InspirationCards id={id} items={items} /> : <p>Les inspirations sont momentanément indisponibles.</p>
    ) : access.hash ? (
      <>
        <p>Saisis le mot de passe transmis par ton consultant.</p>
        <form className={styles.login} action={unlock}>
          <label>Mot de passe<input name="inspiration_password" type="password" autoComplete="current-password" maxLength={128} required /></label>
          {result === "invalid" && <p role="alert">Le mot de passe est incorrect.</p>}
          {result === "limited" && <p role="alert">Trop de tentatives. Réessaie dans quelques minutes.</p>}
          <button>Accéder aux inspirations</button>
        </form>
        <p>{contact}</p>
      </>
    ) : <p>L’accès privé n’est pas encore configuré. {contact}.</p>}
  </main>;
}
