"use server";

import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { meetingPromoCode } from "../../../lib/crm/meeting-promo.mjs";
import { readPublicCustomer } from "../../../lib/crm/public-customer.mjs";
import { paymentMethod } from "../../../lib/crm/payment-links.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { readCart } from "../../../lib/public-catalogue/model.mjs";

const messages = {
  catalogue: "Ce catalogue est indisponible.",
  context: "La réunion ou la mallette n’est plus disponible.",
  cart: "Vérifiez les articles et quantités de votre panier. Un article a pu devenir indisponible.",
  promo: "Ce code promo n'est pas disponible.",
  delivery: "Vérifiez votre mode et vos coordonnées de livraison. Si l’option a changé, rechargez la page.",
  payment: "Ce moyen de paiement n’est plus disponible. Rechargez la page pour actualiser les options.",
  price: "Le montant a changé. Recalculez le total avant d’envoyer la commande.",
};

export async function catalogueCheckout(id, token, input, form) {
  const cart = readCart(input?.cart);
  if (typeof id !== "string" || !hostUuid.test(id) ||
      (token !== null && (typeof token !== "string" || !hostUuid.test(token))) || !cart) {
    return { error: messages.cart };
  }
  const rawCode = typeof input.code === "string" ? input.code.trim() : "";
  const code = rawCode ? meetingPromoCode(rawCode) : "";
  if (code === null) return { error: messages.promo };
  const mode = ["grouped", "individual"].includes(input.mode) ? input.mode : null;
  const customer = form instanceof FormData ? readPublicCustomer(form) : null;
  const destination = form instanceof FormData ? String(form.get("destination") ?? "").trim() : null;
  if (form !== undefined && (!customer || typeof input.submission !== "string" || !hostUuid.test(input.submission) ||
      !Number.isSafeInteger(input.total) || input.total < 0 || input.total > 199999998)) {
    return { error: "Vérifiez vos coordonnées et le total de la commande." };
  }
  if (destination && destination.length > 500) return { error: messages.delivery };

  const db = createAdminSupabase();
  const args = { catalogue: id, cart, code_input: code, submission: customer ? input.submission : null,
    expected_total: customer ? input.total : null, customer_data: customer, destination };
  const paymentId = customer && typeof input.payment === "string" && input.payment.length <= 100 ? input.payment : null;
  const deliveryId = typeof input.mode === "string" && input.mode.length <= 43 ? input.mode : null;
  const { data, error } = token === null ?
    await db.rpc("checkout_public_catalogue_order", { ...args, delivery_input: deliveryId, payment_input: paymentId || null }) :
    await db.rpc("checkout_public_catalogue", { ...args, context_token: token, mode_input: mode });
  if (error || !data) return { error: "La commande n’a pas pu être traitée. Réessayez ou contactez votre consultant." };
  if (data.error) return { error: messages[data.error] ?? messages.catalogue };
  if (!data.submitted || token !== null) return data;
  const payment = data.payment ? paymentMethod(data.payment, data.payment_index) : null;
  return { submitted: true, number: data.number, total: data.total, paymentDue: data.payment_due,
    payment: payment?.active ? { label: payment.label, url: payment.url, instructions: payment.instructions } : null };
}
