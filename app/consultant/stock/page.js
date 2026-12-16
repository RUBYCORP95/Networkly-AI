import Link from "next/link";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import Stock from "./Stock";
import styles from "../consultant.module.css";

export const metadata = { title: "Stock communautaire · TESAMI" };
async function identity() {
  const a = await requireConsultant(await createServerSupabase());
  if (!a.ok || a.profile.account_status === "suspended") redirect("/");
  return a.user.id;
}
async function change(data) {
  "use server";
  const uid = await identity();
  const { error } = await createAdminSupabase().rpc("tesami_change", {
    uid,
    op: data.get("op"),
    payload: Object.fromEntries(
      [...data].filter(([key]) => !key.startsWith("$")),
    ),
  });
  redirect(
    "/consultant/stock?tab=" +
      encodeURIComponent(data.get("tab")) +
      "&result=" +
      (error ? (error.code === "23505" ? "duplicate" : "error") : "ok"),
  );
}
export default async function Page({ searchParams }) {
  const uid = await identity();
  const db = createAdminSupabase();
  const { tab, result } = await searchParams;
  const [mine, market, products, requests, history, coords] = await Promise.all(
    [
      db
        .from("tesami_inventory")
        .select("*")
        .eq("owner_id", uid)
        .order("reference"),
      db.rpc("tesami_market", { uid }),
      db
        .from("public_catalogue_products")
        .select("id,title,reference")
        .eq("visible", true)
        .eq("verified", true)
        .order("reference"),
      db
        .from("tesami_requests")
        .select(
          "*,tesami_cases(closed,decision,opened),tesami_stock!inner(owner_id,public_catalogue_products(reference,title))",
        )
        .eq("buyer", uid)
        .order("updated", { ascending: false }),
      db
        .from("tesami_log")
        .select(
          "*,tesami_stock!inner(owner_id,public_catalogue_products(reference,title))",
        )
        .eq("tesami_stock.owner_id", uid)
        .order("id", { ascending: false }),
      db.from("tesami_stock").select("id,lat,lng").eq("owner_id", uid),
    ],
  );
  const incoming = await db
    .from("tesami_requests")
    .select(
      "*,tesami_cases(closed,decision,opened),tesami_stock!inner(owner_id,public_catalogue_products(reference,title))",
    )
    .eq("tesami_stock.owner_id", uid)
    .order("updated", { ascending: false });
  const failed = [
    coords,
    mine,
    market,
    products,
    requests,
    incoming,
    history,
  ].some((x) => x.error);
  return (
    <main className={styles.page}>
      <Link href="/consultant">← Espace consultant</Link>
      <h1>Stock communautaire</h1>
      {failed ? (
        <p role="alert">
          Stock indisponible. Réessaie dans quelques instants ou contacte
          l’administration.
        </p>
      ) : (
        <Stock
          {...{ change, tab, result }}
          mine={mine.data.map((x) => ({
            ...x,
            ...coords.data.find((c) => c.id === x.id),
          }))}
          market={market.data}
          products={products.data}
          requests={[
            ...incoming.data.map((r) => ({ ...r, incoming: true })),
            ...requests.data,
          ].map(({ tesami_stock, tesami_cases, deadline, ...r }) => ({
            ticket: tesami_cases.sort((a, b) =>
              b.opened.localeCompare(a.opened),
            )[0],
            ...r,
            ...tesami_stock.public_catalogue_products,
            deadline,
            state:
              deadline && Date.parse(deadline) <= Date.now()
                ? "expired"
                : r.state,
          }))}
          history={history.data.map(
            ({ tesami_stock, created, previous, current_qty, reason }) => [
              created,
              tesami_stock.public_catalogue_products.reference,
              reason,
              previous,
              current_qty,
            ],
          )}
        />
      )}
    </main>
  );
}
