"use client";
import { useState } from "react";
export default function City({ initial, onPick }) {
  const [name, set] = useState(initial?.location || "");
  const [choices, list] = useState([]);
  const [point, pick] = useState(initial);
  const [message, tell] = useState("");
  function select(city) {
    set(city.location);
    pick(city);
    onPick?.(city);
    tell("");
    list([]);
  }
  async function lookup() {
    tell("Recherche…");
    try {
      const key = /^\d{5}$/.test(name) ? "codePostal" : "nom";
      const res = await fetch(
        "https://geo.api.gouv.fr/communes?" +
          key +
          "=" +
          encodeURIComponent(name.trim()) +
          "&fields=nom,centre,codeDepartement&limit=10",
        { signal: AbortSignal.timeout(6000) },
      );
      const cities = (await res.json()).filter((c) => c.centre);
      list(cities);
      tell(
        cities.length
          ? "Choisis la commune correspondante."
          : "Commune introuvable.",
      );
    } catch {
      tell("Recherche indisponible. Réessaie plus tard.");
    }
  }
  return (
    <div>
      <label>
        {onPick ? "Point de départ" : "Ville visible du réseau"}
        <input
          name={onPick ? undefined : "location"}
          placeholder="Commune ou code postal français"
          maxLength={80}
          value={name}
          onChange={(e) => {
            set(e.target.value);
            list([]);
            pick(null);
            onPick?.(null);
            tell("");
          }}
        />
      </label>
      {!onPick && (
        <>
          <input type="hidden" name="lat" value={point?.lat ?? ""} />
          <input type="hidden" name="lng" value={point?.lng ?? ""} />
        </>
      )}
      <button
        type="button"
        disabled={name.trim().length < 2 || message === "Recherche…"}
        onClick={lookup}
      >
        Localiser la commune
      </button>
      <small role="status">
        {message ||
          (point?.lat != null
            ? "Centre de commune sélectionné"
            : "Localisation facultative via geo.api.gouv.fr")}
      </small>
      {choices.map((c) => (
        <button
          type="button"
          key={c.code}
          onClick={() =>
            select({
              location: c.nom + " (" + c.codeDepartement + ")",
              lat: c.centre.coordinates[1],
              lng: c.centre.coordinates[0],
            })
          }
        >
          {c.nom} ({c.codeDepartement})
        </button>
      ))}
    </div>
  );
}
