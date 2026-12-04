import { makeOrderPdf } from "../crm/order-pdf.mjs";
import { orderFields, receiptNumber } from "../crm/order-receipt.mjs";
import { savedOrderTotals } from "../crm/order-pricing.mjs";
import { formatEuros } from "../crm/money.mjs";

const maxAttempts = 5;
const queue = "notification_emails";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const formatDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris",
});
const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => String(value).replace(/[&<>"']/g, char => escapes[char]);

export async function notificationEmail(db, job, origin) {
  let order;
  if (job.order_id) {
    const result = await db.from("crm_orders").select(orderFields + ",delivery_address,catalogue_request_id")
      .eq("id", job.order_id).eq("owner_id", job.consultant_id).maybeSingle();
    if (result.error) throw new Error("Lecture de la commande impossible");
    if (!result.data) return { error: "Commande introuvable" };
    order = result.data;
  }
  const customer = job.audience === "customer";
  const recipient = (customer ? order?.buyer?.email : job.email)?.trim();
  if (!recipient || !emailPattern.test(recipient)) return { error: "Adresse e-mail du destinataire absente ou invalide" };

  const link = !customer && job.action_url ? new URL(job.order_id ? "/notification-commande/" + job.order_id : job.action_url, origin).href : null;
  const name = customer ? order.buyer?.name : job.full_name;
  const intro = name ? "Bonjour " + name.trim().split(/\s+/)[0] + "," : "Bonjour,";
  let subject = job.title;
  let content = [intro, job.message];
  let attachment;
  if (order) {
    const reference = receiptNumber(order);
    const total = formatEuros(savedOrderTotals(order).total);
    if (customer) {
      subject = "Votre commande TESAMI " + reference;
      content = [intro, "Nous vous confirmons que votre commande a bien été transmise à votre conseiller.",
        "Numéro de commande : " + reference, "Montant total : " + total,
        "Votre conseiller : " + (order.seller?.name ?? ""),
        "Votre conseiller reviendra vers vous pour finaliser votre commande et organiser sa livraison.",
        "Merci pour votre confiance."];
    } else {
      subject += " · " + reference;
      content.push("Numéro : " + reference, "Client : " + (order.buyer?.name ?? ""),
        "Date : " + formatDate.format(new Date(order.created_at)),
        "Nombre de produits : " + order.items.reduce((sum, item) => sum + item.quantity, 0),
        "Montant total : " + total);
      if (job.type !== "payment") {
        content.push("Provenance : " + ({ catalogue: "Catalogue en ligne", qr: "QR code du catalogue", host: "Hôte / Hôtesse", case: "Mallette voyageuse" })[job.type],
          "Statut : En attente de traitement", "Vous trouverez le bon de commande en pièce jointe.");
        const address = order.meeting_delivery_mode !== "grouped" ? order.delivery_address : null;
        const pdf = await makeOrderPdf(address ? { ...order, buyer: { ...order.buyer, address } } : order);
        attachment = [{ name: reference + ".pdf", content: Buffer.from(pdf).toString("base64") }];
      }
    }
  }
  const button = job.order_id ? "Consulter ma commande" : "Ouvrir TESAMI";
  return {
    to: [{ email: recipient }], subject, attachment,
    textContent: [...content, ...(link ? [button + " : " + link] : []), "L’équipe TESAMI"].join("\n\n"),
    htmlContent: content.map(line => "<p>" + escape(line) + "</p>").join("") +
      (link ? '<p><a href="' + escape(link) + '">' + button + "</a></p>" : "") + "<p>L’équipe TESAMI</p>",
  };
}

async function send(db, job, key, origin) {
  const email = await notificationEmail(db, job, origin);
  if (email.error) return { state: "failed", last_error: email.error };
  const idempotencyKey = "tesami-notification-" + job.id;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json" },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      ...email,
      sender: { name: "TESAMI", email: process.env.BREVO_TRANSACTIONAL_SENDER || "no-reply@tesami.fr" },
      headers: { idempotencyKey },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (response.ok || (result.code === "duplicate_parameter" && /idempotency key/i.test(result.message ?? ""))) {
    return { state: "sent", provider_id: typeof result.messageId === "string" ? result.messageId : null };
  }
  const code = typeof result.code === "string" && /^[a-z_]{1,50}$/i.test(result.code) ? " · " + result.code : "";
  return {
    state: response.status === 429 || response.status >= 500 ? "queued" : "failed",
    last_error: "Brevo HTTP " + response.status + code,
  };
}

export async function sendPendingNotificationEmails(db) {
  const key = process.env.BREVO_TRANSACTIONAL_API_KEY;
  if (!key) throw new Error("Clé Brevo transactionnelle absente");
  const origin = process.env.NEXT_PUBLIC_APP_URL || "https://app.tesami.fr";
  const expired = await db.from(queue).update({
    state: "failed", next_at: null, last_error: "Délai de traitement dépassé",
  }).eq("state", "sending").gte("attempts", maxAttempts).lte("next_at", new Date().toISOString());
  if (expired.error) throw new Error("File d’e-mails indisponible");

  const { data: jobs, error } = await db.rpc("claim_notification_emails");
  if (error) throw new Error("Lecture de la file d’e-mails impossible");
  const results = await Promise.all((jobs ?? []).map(async job => {
    const outcome = await send(db, job, key, origin).catch(() => ({
      state: "queued", last_error: "Erreur réseau ou préparation du message impossible",
    }));
    const state = outcome.state === "queued" && job.attempts >= maxAttempts ? "failed" : outcome.state;
    const { error: writeError } = await db.from(queue).update({
      ...outcome, state, last_error: outcome.last_error ?? null,
      sent_at: state === "sent" ? new Date().toISOString() : null,
      next_at: state === "queued" ? new Date(Date.now() + 60000 * 2 ** (job.attempts - 1)).toISOString() : null,
    }).eq("id", job.id).eq("attempts", job.attempts).eq("state", "sending");
    if (writeError) throw new Error("État d’envoi indisponible");
    return state;
  }));
  return { sent: results.filter(state => state === "sent").length, failed: results.filter(state => state === "failed").length };
}
