const messages = {
  request: "Tu as reçu une nouvelle demande.",
  accepted:
    "Ta réservation est acceptée. Organise le retrait ou l’expédition sous 48 h.",
  refused: "Ta demande a été refusée.",
  cancelled: "La réservation a été annulée.",
  ready: "Ton produit est prêt à retirer.",
  sent: "Ton produit a été expédié.",
  done: "La réception a été confirmée.",
  report: "Un litige suspend la confirmation de réception.",
  release: "Le litige est clos et la réservation annulée.",
  resume: "Le litige est clos. Le transfert peut reprendre.",
};
export async function sendStockMail(
  db,
  key = process.env.BREVO_TRANSACTIONAL_API_KEY,
  send = fetch,
) {
  if (!key) throw new Error("Brevo indisponible");
  const { data, error } = await db.rpc("tesami_claim_mail");
  if (error) throw error;
  const url = new URL(
    "/consultant/stock?tab=2",
    process.env.NEXT_PUBLIC_APP_URL || "https://app.tesami.fr",
  ).href;
  await Promise.all(
    data.map(async (job) => {
      const response = await send("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": key, "content-type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          sender: { name: "TESAMI", email: "no-reply@tesami.fr" },
          to: [{ email: job.email }],
          subject: "Stock communautaire · TESAMI",
          textContent:
            messages[job.event] + "\n\nConsulter tes réservations sur " + url,
          headers: { IdempotencyKey: job.id },
        }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        if (
          err.code !== "duplicate_parameter" ||
          !/idempotency key/i.test(err.message)
        )
          throw new Error("Envoi refusé");
      }
      const result = await db.from("tesami_mail").delete().eq("id", job.id);
      if (result.error) throw result.error;
    }),
  );
  return data.length;
}
