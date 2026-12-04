import "server-only";
import { paypalCall, cancelPayPalSubscription } from "../payments/paypal";
import { cancelMollieSubscription, getMollieSubscription, listMollieSubscriptions } from "../payments/mollie";
import { sheetsAccessToken } from "../google/sheets";

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function readConsultant(db, id) {
  const [profile, membership, auth] = await Promise.all([
    db.from("profiles").select("full_name,is_admin,account_status,subscription_status,payment_provider,provider_customer_id,subscription_id,directory_reference").eq("id", id).maybeSingle(),
    db.from("lead_team_memberships").select("applicant_name,status").eq("user_id", id).maybeSingle(),
    db.auth.admin.getUserById(id),
  ]);
  const account = unwrap(profile);
  if (!account || account.is_admin) return null;
  const { user } = unwrap(auth);
  if (!user?.email) return null;
  return { account, member: unwrap(membership), user };
}

export async function previewConsultant(db, id) {
  const target = await readConsultant(db, id);
  if (!target) return null;
  const { account, member, user } = target;
  const counts = await Promise.all(["crm_clients", "crm_orders", "crm_client_invoices"].map(table =>
    db.from(table).select("*", { count: "exact", head: true }).eq("owner_id", id)
  ));
  for (const count of counts) unwrap(count);
  return {
    id,
    name: account.full_name || member?.applicant_name || user.user_metadata?.full_name || "Nom non renseigné",
    email: user.email,
    createdAt: user.created_at,
    status: !user.email_confirmed_at || member?.status === "pending" ? "En attente de validation" :
      account.account_status === "suspended" ? "Suspendu" : "Actif",
    clients: counts[0].count,
    orders: counts[1].count,
    invoices: counts[2].count,
    subscription: [account.payment_provider, account.subscription_status].filter(Boolean).join(" · "),
  };
}

export async function endSubscription(account) {
  const { payment_provider: provider, provider_customer_id: customerId, subscription_id: subscriptionId } = account;
  if (provider === "mollie" && customerId) {
    const subscriptions = await listMollieSubscriptions(customerId);
    if (subscriptionId && !subscriptions.some(subscription => subscription.id === subscriptionId)) {
      throw new Error("Abonnement Mollie introuvable pour ce client.");
    }
    for (const sub of subscriptions) {
      if (!["canceled", "completed"].includes(sub.status)) {
        await cancelMollieSubscription({ customerId, subscriptionId: sub.id });
      }
      const verified = await getMollieSubscription(customerId, sub.id);
      if (!["canceled", "completed"].includes(verified.status)) throw new Error("Résiliation Mollie non confirmée.");
    }
    return subscriptions.length ? "cancelled" : "none";
  }
  if (provider === "paypal" && subscriptionId) {
    const path = "/v1/billing/subscriptions/" + encodeURIComponent(subscriptionId);
    const before = await paypalCall(path);
    if (!["CANCELLED", "EXPIRED"].includes(before?.status)) {
      await cancelPayPalSubscription({ subscriptionId, reason: "Closure of the TESAMI account" });
    }
    const after = await paypalCall(path);
    if (!["CANCELLED", "EXPIRED"].includes(after?.status)) throw new Error("Résiliation PayPal non confirmée.");
    return "cancelled";
  }
  if (provider || customerId || subscriptionId ||
      ["active", "trialing", "past_due"].includes(account.subscription_status)) {
    throw new Error("Coordonnées de l’abonnement à vérifier.");
  }
  return "none";
}

export async function removeConsultantSectors(db, id, directoryReference, legacyReviewed) {
  const spreadsheet = process.env.CONSULTANTS_SECTEURS_SHEET_ID;
  if (!spreadsheet) return;
  if (!directoryReference) throw new Error("Référence d’annuaire indisponible.");
  const member = unwrap(await db.from("lead_team_memberships")
    .select("sponsor_code,consultant_identifier").eq("user_id", id).maybeSingle());
  const sponsorCodes = new Set([member?.sponsor_code, member?.consultant_identifier]
    .map(value => value?.trim().toLowerCase()).filter(Boolean));
  const token = await sheetsAccessToken();
  const root = "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(spreadsheet);
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const response = await fetch(root + "/values/" + encodeURIComponent("'Feuil1'!A:F"), { headers, cache: "no-store" });
  if (!response.ok) throw new Error("Lecture de l’annuaire impossible.");
  const { values = [] } = await response.json();
  const ranges = [];
  let ambiguous = false;
  for (const [index, row] of values.slice(1).entries()) {
    if (row[5] === directoryReference) ranges.push("'Feuil1'!A" + (index + 2) + ":F" + (index + 2));
    else if (!row[5] && sponsorCodes.has(row[4]?.trim().toLowerCase())) ambiguous = true;
  }
  if (ambiguous && !legacyReviewed) throw new Error("Ligne Google Sheets sans propriétaire vérifiable.");
  if (!ranges.length) return;
  const cleared = await fetch(root + "/values:batchClear", {
    method: "POST", headers, body: JSON.stringify({ ranges }), cache: "no-store",
  });
  if (!cleared.ok) throw new Error("Suppression des secteurs impossible.");
}

export async function removeConsultantObjects(db, id, attempt) {
  for (let batch = 0; batch < 20; batch++) {
    const objects = unwrap(await db.rpc("consultant_deletion_objects", { p_target: id, p_attempt: attempt }));
    if (!objects.length) return;
    const byBucket = Map.groupBy(objects, object => object.bucket);
    for (const [bucket, entries] of byBucket) {
      unwrap(await db.storage.from(bucket).remove(entries.map(object => object.path)));
    }
  }
  throw new Error("Des fichiers restent à supprimer.");
}
