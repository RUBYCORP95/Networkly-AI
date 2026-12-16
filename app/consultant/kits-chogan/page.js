import StockTabs from "../StockTabs";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MapPin, Plus, ShoppingBag, Mail } from "lucide-react";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { kitUser } from "./access";
import { withdraw } from "./actions";
import { path } from "./model.mjs";
import KitForm from "./KitForm";
import styles from "../consultant.module.css";
import css from "./kits.module.css";

export const metadata = { title: "Kits Chogan · Stock d’équipe · TESAMI" };
export const dynamic = "force-dynamic";
const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Europe/Paris" });
const notices = { published: "Ton annonce est en ligne.", removed: "Annonce retirée.", failed: "Impossible de retirer cette annonce." };
const size = 12;

async function Listings({ params, user }) {
  const mine = params.mine === "1";
  const city = typeof params.city === "string" ? params.city.trim().slice(0, 80) : "";
  const page = typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page) ? Number(params.page) : 1;
  const start = (page - 1) * size;
  const query = createAdminSupabase().from("chogan_kits")
    .select("id,owner_id,title,city,price_cents,description,contact_email,created_at", { count: "exact" });
  if (mine) query.eq("owner_id", user.id);
  if (city) query.ilike("city", "%" + city.replace(/[\\%_]/g, "\\$&") + "%");
  const { data, error, count } = await query.order("created_at", { ascending: false }).order("id").range(start, start + size - 1);
  const href = n => path + "?" + new URLSearchParams({ city, mine: mine ? "1" : "0", page: String(n) });
  return <>
    <div className={css.tools}>
      <div className={css.tabs}>
        <Link aria-current={!mine ? "page" : undefined} href={path}>Toutes les annonces</Link>
        <Link aria-current={mine ? "page" : undefined} href={path + "?mine=1"}>Mes annonces</Link>
      </div>
      <form className={css.filter} action={path}>
        {mine && <input type="hidden" name="mine" value="1" />}
        <input aria-label="Rechercher par ville" name="city" maxLength={80} placeholder="Ville" defaultValue={city} />
        <button>Rechercher</button>
      </form>
    </div>
    {error ? <p role="alert">Annonces indisponibles pour le moment.</p> : <>
      {!data.length ? <div className={css.empty}>
        <ShoppingBag size={36} />
        <h2>{city || page > 1 ? "Aucune annonce trouvée" : mine ? "Tu n’as pas encore publié de kit" : "Aucun kit en vente pour le moment"}</h2>
        <Link href={city || page > 1 ? path + (mine ? "?mine=1" : "") : path + "?new=1"}>
          {city || page > 1 ? "Réinitialiser la recherche" : "Déposer une annonce"}
        </Link>
      </div> : <>
        <h2>{count} {count === 1 ? "annonce" : "annonces"}</h2>
        <div className={css.grid}>
          {data.map(item => <article key={item.id} className={css.card}>
            <a href={path + "/photo/" + item.id} target="_blank" rel="noreferrer">
              <img src={path + "/photo/" + item.id} loading="lazy" alt={"Agrandir la photo · " + item.title} />
            </a>
            <div className={css.body}>
              <strong>{euro.format(item.price_cents / 100)}</strong>
              <h3>{item.title}</h3>
              <span><MapPin size={16} /> {item.city}</span>
              <time dateTime={item.created_at}>{date.format(new Date(item.created_at))}</time>
              <p>{item.description}</p>
              {item.owner_id === user.id ? <details>
                <summary>Retirer mon annonce</summary>
                <form action={withdraw}>
                  <input type="hidden" name="id" value={item.id} />
                  <button>Confirmer le retrait définitif</button>
                </form>
              </details> : <a className={css.primary} href={"mailto:" + item.contact_email + "?subject=" + encodeURIComponent("Kit Chogan · " + item.title)}>
                <Mail size={17} /> Contacter le vendeur
              </a>}
            </div>
          </article>)}
        </div>
      </>}
      <nav className={css.tools} aria-label="Pages des annonces">
        {page > 1 && <Link href={href(page - 1)}>← Précédente</Link>}
        {start + size < count && <Link href={href(page + 1)}>Suivante →</Link>}
      </nav>
    </>}
  </>;
}

export default async function Kits({ searchParams }) {
  const user = await kitUser();
  if (!user) redirect("/");
  const params = await searchParams;
  const posting = params.new === "1";
  return <main className={styles.page}>
    <Link href="/consultant">← Espace consultant</Link>
    <h1>Stock d’équipe</h1>
    <StockTabs kits />
    <header className={css.hero}>
      <div><h2>Kits Chogan</h2><p>Achète ou revends un kit entre consultants.</p></div>
      <Link className={css.primary} href={posting ? path : path + "?new=1"}>
        {posting ? "Retour aux annonces" : <><Plus size={18} /> Déposer une annonce</>}
      </Link>
    </header>
    {typeof params.result === "string" && Object.hasOwn(notices, params.result) && <p role="status">{notices[params.result]}</p>}
    {posting ? <KitForm email={user.email} /> : <Listings params={params} user={user} />}
  </main>;
}
