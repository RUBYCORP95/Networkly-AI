import { escapeHtml, receiptNumber } from "./order-receipt.mjs";

async function notify(job, apiKey, ordersUrl) {
  if (!job.recipient) return "failed";
  const reference = receiptNumber({ id: job.order_id, order_number: job.order_number });
  const summary = "Une nouvelle commande (" + reference + ") a été passée depuis votre catalogue TESAMI.";
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json" },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      sender: { name: "TESAMI", email: "no-reply@tesami.fr" },
      to: [{ email: job.recipient }],
      subject: "Nouvelle commande catalogue · " + reference,
      textContent: summary + "\n\nOuvrez vos bons de commande pour consulter les détails : " + ordersUrl,
      htmlContent: "<p>" + escapeHtml(summary) +
        '</p><p><a href="' + escapeHtml(ordersUrl) + '">Consulter les bons de commande</a></p>',
      headers: { IdempotencyKey: job.order_id },
    }),
  });
  if (response.ok) return "sent";
  const rejection = await response.json().catch(() => ({}));
  if (rejection.code === "duplicate_parameter" && /idempotency key/i.test(rejection.message ?? "")) return "sent";
  if (response.status === 429 || response.status >= 500) return "queued";
  const code = typeof rejection.code === "string" && /^[a-z_]{1,50}$/.test(rejection.code)
    ? rejection.code : "unknown";
  console.warn("Brevo catalogue consultant email rejected", { status: response.status, code });
  return "failed";
}

export async function sendPendingCatalogueConsultantEmails(db) {
  const key = process.env.BREVO_TRANSACTIONAL_API_KEY;
  if (!key) throw new Error("Brevo transactionnel indisponible");

  const ordersUrl = new URL("/consultant/clients?view=orders", process.env.NEXT_PUBLIC_APP_URL || "https://app.tesami.fr").href;
  const queue = "crm_catalogue_consultant_emails";
  const expired = await db.from(queue).update({ state: "failed", next_at: null })
    .eq("state", "sending").eq("attempts", 3).lte("next_at", new Date().toISOString());
  if (expired.error) throw new Error("File des notifications catalogue indisponible");

  const { data: jobs, error } = await db.rpc("claim_catalogue_consultant_emails");
  if (error) throw new Error("File des notifications catalogue indisponible");

  const results = await Promise.all((jobs ?? []).map(async job => {
    const outcome = await notify(job, key, ordersUrl).catch(() => "queued");
    const state = outcome === "queued" && job.attempts >= 3 ? "failed" : outcome;
    const updated = await db.from(queue).update({
      state,
      next_at: state === "queued" ? new Date(Date.now() + 60000).toISOString() : null,
      sent_at: state === "sent" ? new Date().toISOString() : null,
    }).eq("order_id", job.order_id).eq("attempts", job.attempts).eq("state", "sending");
    if (updated.error) throw new Error("Statut de la notification catalogue indisponible");
    return state;
  }));
  return {
    sent: results.filter(state => state === "sent").length,
    failed: results.filter(state => state === "failed").length,
  };
}
