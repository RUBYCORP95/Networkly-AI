"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import City from "./City";
import { distance } from "../../../lib/crm/stock-distance.mjs";
import css from "./stock.module.css";
const tabs = ["Mon stock", "Réseau", "Réservations", "Historique"];
const status = {
  pending: "En attente",
  accepted: "Acceptée",
  ready: "Prête à retirer",
  sent: "Expédiée",
  done: "Terminée",
  cancelled: "Annulée",
  expired: "Expirée",
  refused: "Refusée",
};
function Submit({ op, children }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} name="op" value={op}>
      {children}
    </button>
  );
}
function Qty({ min = 1, max, value = min }) {
  return (
    <label>
      Quantité
      <input
        name="qty"
        type="number"
        min={min}
        max={max}
        required
        defaultValue={value}
      />
    </label>
  );
}
export default function Stock({
  mine,
  market,
  products,
  requests,
  history,
  tab,
  result,
  change,
}) {
  const [view, set] = useState(tabs[tab] ? Number(tab) || 0 : 0);
  const [query, search] = useState("");
  const low = mine.filter((x) => x.available <= x.threshold);
  const total = (fn) => mine.reduce((sum, x) => sum + fn(x), 0);
  const [origin, locate] = useState(null);
  const [radius, range] = useState(50);
  const [team, restrict] = useState(false);
  const nearby = market
    .map((x) => ({ ...x, km: distance(origin, x) }))
    .filter(
      (x) => (!team || x.team) && (!origin || (x.km != null && x.km <= radius)),
    )
    .sort((a, b) => a.km - b.km);
  const rows = [mine, nearby, requests, history][view].filter((x) =>
    (Array.isArray(x)
      ? x.join(" ")
      : [x.reference, x.title, x.category, x.location].join(" ")
    )
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function fields(stock, request) {
    return (
      <>
        <input type="hidden" name="tab" value={view} />
        <input type="hidden" name="stock" value={stock || ""} />
        {request && <input type="hidden" name="request" value={request} />}
      </>
    );
  }
  function download() {
    const csv = [
      ["Date UTC", "Référence", "Mouvement", "Avant", "Après"],
      ...rows,
    ]
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[\s]*[=+@-]/, "’$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "stock.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className={css.stock}>
      <section>
        {[
          ["Unités", total((x) => x.qty)],
          ["Réservées", total((x) => x.qty - x.available)],
          ["Valeur renseignée", total((x) => x.qty * x.cost).toFixed(2) + " €"],
          ["Stock faible", low.length],
        ].map(([label, n]) => (
          <div key={label}>
            {label}
            <strong>{n}</strong>
          </div>
        ))}
      </section>
      <nav>
        {tabs.map((t, i) => (
          <button
            key={t}
            aria-pressed={i === view}
            onClick={() => {
              set(i);
              search("");
            }}
          >
            {t}
            {i === 2
              ? " · " +
                requests.filter((r) => r.incoming && r.state === "pending")
                  .length
              : ""}
          </button>
        ))}
      </nav>
      {result && (
        <p role="status">
          {result === "ok"
            ? "Enregistré."
            : result === "duplicate"
              ? "Cette référence est déjà dans ton stock."
              : "Opération refusée. Vérifie les quantités et le statut de la demande."}
        </p>
      )}
      {view === 0 && (
        <form action={change}>
          {fields()}
          <label>
            Ajouter depuis le catalogue
            <select required name="product" defaultValue="">
              <option value="">Choisir une référence</option>
              {products
                .filter((p) => !mine.some((x) => x.product === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference} · {p.title}
                  </option>
                ))}
            </select>
          </label>
          <Qty />
          <Submit op="add">Ajouter en privé</Submit>
        </form>
      )}
      <input
        type="search"
        aria-label="Rechercher"
        placeholder="Référence, nom, catégorie, ville…"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {view === 1 && (
        <article>
          <label>
            <input
              type="checkbox"
              checked={team}
              onChange={(e) => restrict(e.target.checked)}
            />{" "}
            Mon équipe uniquement (même parrain)
          </label>
          <City onPick={locate} />
          {origin && (
            <label>
              Rayon entre communes
              <select
                value={radius}
                onChange={(e) => range(Number(e.target.value))}
              >
                {[5, 10, 25, 50, 100, 250].map((n) => (
                  <option key={n} value={n}>
                    {n} km
                  </option>
                ))}
              </select>
              <small>
                Les produits sans commune localisée sont masqués. Efface le
                point de départ pour les retrouver.
              </small>
            </label>
          )}
        </article>
      )}
      {view === 3 && <button onClick={download}>Exporter en CSV</button>}
      {!rows.length && (
        <p>
          {query
            ? "Aucun résultat."
            : [
                "Ajoute ton premier produit depuis le catalogue.",
                "Aucun produit partagé disponible.",
                "Aucune réservation.",
                "Aucun mouvement.",
              ][view]}
        </p>
      )}
      {view === 3
        ? rows.map(([date, ref, reason, before, after], i) => (
            <article key={i}>
              {ref} · {reason} · {before} → {after}
              <small>
                {new Date(date).toLocaleString("fr-FR", {
                  timeZone: "Europe/Paris",
                })}{" "}
                (Paris)
              </small>
            </article>
          ))
        : rows.map((x) => (
            <article key={x.id + ":" + x.revision}>
              {x.photo_url?.startsWith("https://") && (
                <img referrerPolicy="no-referrer" src={x.photo_url} alt="" />
              )}
              <b>
                {x.reference} · {x.title}
              </b>
              {view === 0 ? (
                <>
                  <p>
                    {x.available} disponible(s) sur {x.qty} ·{" "}
                    {x.listed ? "Partagé" : "Privé"}{" "}
                    {x.available <= x.threshold && " · Stock faible"}
                  </p>
                  <details>
                    <summary>Modifier et partager</summary>
                    <form action={change}>
                      {fields(x.id)}
                      <input type="hidden" name="revision" value={x.revision} />
                      <Qty min={x.qty - x.available} value={x.qty} />
                      <label>
                        Seuil d’alerte
                        <input
                          type="number"
                          min="0"
                          name="threshold"
                          required
                          defaultValue={x.threshold}
                        />
                      </label>
                      <label>
                        Prix d’achat privé (€)
                        <input
                          type="number"
                          min="0"
                          step=".01"
                          name="cost"
                          defaultValue={x.cost ?? ""}
                        />
                      </label>
                      <City initial={x} />
                      <label>
                        <input
                          type="checkbox"
                          name="shared"
                          defaultChecked={x.shared}
                        />{" "}
                        Partager avec les consultants vérifiés
                      </label>
                      <Submit op="save">Enregistrer</Submit>
                    </form>
                  </details>
                </>
              ) : view === 1 ? (
                <>
                  <p>
                    {x.location || "Ville non précisée"}{" "}
                    {x.km != null && " · ≈ " + Math.round(x.km) + " km"}{" "}
                    {x.team && " · Mon équipe"} · {x.available} disponible(s)
                  </p>
                  <details>
                    <summary>Réserver</summary>
                    <form action={change}>
                      {fields(x.id)}
                      <Qty max={x.available} />
                      <select aria-label="Transaction" name="mode">
                        <option>Cession</option>
                        <option>Échange</option>
                        <option>Don</option>
                      </select>
                      <select name="delivery" aria-label="Livraison">
                        <option>Sur place</option>
                        <option>Expédition</option>
                      </select>
                      <label>
                        Contact transmis au propriétaire
                        <input name="contact" required maxLength={120} />
                      </label>
                      <Submit op="request">Envoyer la demande</Submit>
                    </form>
                  </details>
                </>
              ) : (
                <>
                  <p>
                    {x.incoming ? "Reçue" : "Envoyée"} · {x.amount} unité(s) ·{" "}
                    {x.mode} · {x.delivery} · <b>{status[x.state]}</b>
                  </p>
                  <small>
                    {x.contact}{" "}
                    {x.deadline &&
                      x.state !== "expired" &&
                      " · Échéance " +
                        new Date(x.deadline).toLocaleString("fr-FR", {
                          timeZone: "Europe/Paris",
                        }) +
                        " (Paris)"}
                  </small>
                  {x.ticket?.decision && <p>Décision · {x.ticket.decision}</p>}
                  {x.ticket && !x.ticket.closed ? (
                    <p>Litige en cours · réception suspendue</p>
                  ) : (
                    <>
                      <form action={change}>
                        {fields(x.stock, x.id)}
                        {x.incoming && x.state === "pending" && (
                          <>
                            <Submit op="accepted">Accepter</Submit>
                            <Submit op="refused">Refuser</Submit>
                          </>
                        )}
                        {x.incoming &&
                          x.state === "accepted" &&
                          (x.delivery === "Sur place" ? (
                            <Submit op="ready">Prête à retirer</Submit>
                          ) : (
                            <Submit op="sent">Confirmer l’expédition</Submit>
                          ))}
                        {!x.incoming && ["ready", "sent"].includes(x.state) && (
                          <Submit op="done">Confirmer la réception</Submit>
                        )}
                        {(x.state === "accepted" ||
                          (!x.incoming && x.state === "pending")) && (
                          <Submit op="cancelled">Annuler</Submit>
                        )}
                      </form>
                      {["ready", "sent"].includes(x.state) && (
                        <details>
                          <summary>Signaler un litige</summary>
                          <form action={change}>
                            {fields(x.stock, x.id)}
                            <label>
                              Décris le problème à l’administration
                              <input
                                name="reason"
                                minLength={4}
                                maxLength={500}
                                required
                              />
                            </label>
                            <Submit op="report">Suspendre la réception</Submit>
                          </form>
                        </details>
                      )}
                    </>
                  )}
                </>
              )}
            </article>
          ))}
    </div>
  );
}
