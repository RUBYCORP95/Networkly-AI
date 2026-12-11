"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { createServerSupabase } from "../../../lib/supabase/server";
import { financePath } from "../../../lib/crm/finance.mjs";
import { isBirthday, isDate, parisDate } from "../../../lib/crm/dates.mjs";
import { orderTotals, readDiscount } from "../../../lib/crm/order-pricing.mjs";
import { priceOrder, readLines } from "../../../lib/crm/order";
import { randomBytes, createHash } from "node:crypto";
import { chooseDeliveryMode, deliveryModes } from "../../../lib/crm/delivery-modes.mjs";
import { configuredMethods } from "../../../lib/crm/payment-links.mjs";
import { sellerFields, validOrderPrefix } from "../../../lib/crm/order-receipt.mjs";
import { parseCents } from "../../../lib/crm/money.mjs";

const path = "/consultant/clients";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function consultantClient() {
  const client = await createServerSupabase();
  const access = await requireConsultant(client);
  if (access.status === 401) redirect("/login?next=" + path);
  if (!access.ok) redirect("/");
  return client;
}

function finish(result, id) {
  const params = new URLSearchParams({ result });
  if (id) params.set("client", id);
  redirect(path + "?" + params);
}

export async function saveClient(form) {
  const client = await consultantClient();
  const id = form.get("id");
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim() || null;
  const phone = String(form.get("phone") ?? "").trim() || null;
  const birthday = form.get("birth_date") || "";
  const lead_note = id && form.has("lead_note") ? String(form.get("lead_note") ?? "").trim() || null : undefined;

  if ((id && !uuid.test(id)) || !name || name.length > 120 || phone?.length > 40 || lead_note?.length > 500 ||
      (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
      (birthday && !isBirthday(birthday, parisDate()))) finish("invalid");

  const partial = birthday.length === 5;
  const values = {
    name, email, phone,
    birth_date: !partial && birthday ? birthday : null,
    birth_month: partial ? Number(birthday.slice(0, 2)) : null,
    birth_day: partial ? Number(birthday.slice(3)) : null,
    ...(lead_note !== undefined && { lead_note }),
    birthday_notification: !!birthday && form.get("birthday_notification") === "on",
  };
  const operation = id ? client.from("crm_clients").update(values).eq("id", id).is("archived_at", null) :
    client.from("crm_clients").insert(values);
  const { data, error } = await operation.select("id").single();
  finish(error || !data ? "error" : "client", data?.id);
}

export async function deleteClient(form) {
  const db = await consultantClient();
  const id = form.get("id");
  const adminView = form.get("view") === "manage";
  const params = new URLSearchParams();
  if (adminView) {
    params.set("view", "manage");
    const search = form.get("q");
    if (typeof search === "string" && search) params.set("q", search.slice(0, 120));
  }

  if (typeof id !== "string" || !uuid.test(id)) {
    params.set("result", "invalid");
  } else {
    const { data, error } = await db.rpc("archive_crm_client", { p_client_id: id });
    params.set("result", error || !data ? "delete_error" : "deleted");
    if (!adminView && (error || !data) && form.get("from") === "detail") params.set("client", id);
    if (data && !error) revalidatePath(path);
  }
  redirect(path + "?" + params);
}

export async function addFollowup(form) {
  const client = await consultantClient();
  const id = form.get("client_id");
  const delay = form.get("delay_days");
  if (!uuid.test(id) || typeof delay !== "string" || !/^\d{1,4}$/.test(delay) ||
      Number(delay) < 1 || Number(delay) > 3650) finish("invalid");

  const { error } = await client.from("crm_followups").insert({
    client_id: id, delay_days: Number(delay), notification: form.get("notification") === "on",
  });
  finish(error ? "error" : "followup", id);
}

export async function updateFollowup(form) {
  const client = await consultantClient();
  const id = form.get("id");
  const operation = form.get("operation");
  if (!uuid.test(id) || !["complete", "enable", "disable"].includes(operation)) finish("invalid");
  const values = operation === "complete" ? { completed_at: new Date().toISOString() } :
    { notification: operation === "enable" };
  const { data, error } = await client.from("crm_followups").update(values).eq("id", id)
    .is("completed_at", null).select("client_id").single();
  finish(error || !data ? "error" : "updated", data?.client_id);
}

async function readOrderPricing(form, existingItems, delivery) {
  let details = String(form.get("details") ?? "").trim();
  let total = parseCents(form.get("total"));
  const shipping = parseCents(form.get("shipping")) ?? 0;
  const requested = readLines(form.get("lines"));
  if (Number.isNaN(shipping) || !requested) return { error: "invalid" };

  let discount;
  try { discount = readDiscount(form.get("discount_type"), form.get("discount_value")); }
  catch { return { error: "invalid" }; }
  let items = [];
  if (requested.length) {
    try { ({ items, total } = await priceOrder(requested, { customPricing: true, existingItems })); }
    catch { return { error: "catalogue" }; }
    details = "Bon de commande catalogue";
  }
  if (!details || details.length > 4000 || Number.isNaN(total) || total > 99999999) return { error: "invalid" };
  if (discount && total === null) return { error: "invalid" };
  const { net, savings } = orderTotals(total, discount, shipping);
  return { values: {
    details, total_cents: net, shipping_cents: shipping, items,
    ...(delivery !== undefined && { delivery_method: delivery }),
    order_discount: discount ? { ...discount, applied_cents: savings } : null,
  } };
}

async function selectedMethods(db, form) {
  if (!form.has("payment_selection")) return undefined;
  const { data, error } = await db.from("crm_seller_profiles").select("payment_links").maybeSingle();
  if (error || !data) return null;
  const available = new Set(configuredMethods(data.payment_links).filter(method => method.active).map(method => method.id));
  const selected = [...new Set(form.getAll("payment_method"))];
  return selected.every(id => available.has(id)) ? selected : null;
}

async function selectedDelivery(db, form, order) {
  if (!form.has("delivery_method") || order?.meeting_delivery_mode || order?.catalogue_request_id) return {};
  const { data, error } = await db.from("crm_seller_profiles").select("delivery_modes").maybeSingle();
  if (error || !data) return { error: "invalid_delivery" };
  const method = chooseDeliveryMode(form.get("delivery_method"), deliveryModes(data.delivery_modes), order?.delivery_method);
  return method === undefined ? { error: "invalid_delivery" } : { method };
}

export async function addOrder(form) {
  const client = await consultantClient();
  const id = form.get("client_id");
  if (!uuid.test(id)) finish("invalid");
  const today = parisDate();
  const order_date = form.get("order_date") ?? today;
  const initialStatus = form.get("initial_status") ?? "pending";
  if (!isDate(order_date) || order_date > today || !["pending", "processed"].includes(initialStatus)) finish("invalid", id);
  const state = initialStatus === "processed" ? { status: "completed", payment_status: "paid" } : {};
  const delivery = await selectedDelivery(client, form);
  if (delivery.error) finish(delivery.error, id);
  const { values, error: pricingError } = await readOrderPricing(form, undefined, delivery.method);
  if (pricingError) finish(pricingError, id);
  const { data: seller } = await client.from("crm_seller_profiles").select("name").maybeSingle();
  if (!seller) finish("seller_required", id);
  const methods = await selectedMethods(client, form);
  if (methods === null) finish("invalid_payment", id);
  const { error } = await client.from("crm_orders").insert({
    client_id: id, order_date, ...state, ...values, ...(methods !== undefined && { payment_method_ids: methods }),
  });
  if (!error) {
    revalidatePath(path);
    revalidatePath(financePath);
  }
  finish(error ? "error" : "order", id);
}

export async function editOrder(id, clientId, form) {
  const client = await consultantClient();
  if (!uuid.test(id) || !uuid.test(clientId)) finish("invalid");
  const params = new URLSearchParams({ view: "history", client: clientId });
  const { data: order } = await client.from("crm_orders").select("items,order_date,product_refund_cents,delivery_method,meeting_delivery_mode,catalogue_request_id")
    .eq("id", id).eq("client_id", clientId).maybeSingle();
  let result = "error";
  if (order) {
    const order_date = form.get("order_date") ?? order.order_date;
    const delivery = await selectedDelivery(client, form, order);
    const { values, error: pricingError } = isDate(order_date) && order_date <= parisDate() && !delivery.error
      ? await readOrderPricing(form, order.items, delivery.method) : { error: delivery.error || "invalid" };
    if (pricingError || (order.product_refund_cents ?? 0) > (values.total_cents ?? 0)) {
      params.set("edit", id);
      result = pricingError || "refund_total";
    } else {
      const methods = await selectedMethods(client, form);
      if (methods === null) redirect(path + "?" + new URLSearchParams({ view: "history", client: clientId, edit: id, result: "invalid_payment" }));
      const { data, error } = await client.from("crm_orders").update({
        ...values, order_date, ...(methods !== undefined && { payment_method_ids: methods }),
      })
        .eq("id", id).eq("client_id", clientId).select("id").maybeSingle();
      if (data && !error) {
        revalidatePath(path);
        revalidatePath(financePath);
        result = "order";
      } else params.set("edit", id);
    }
  }
  params.set("result", result);
  redirect(path + "?" + params);
}

export async function updateOrder(form) {
  const client = await consultantClient();
  const id = form.get("id");
  const status = form.get("status");
  const payment_status = form.get("payment_status");
  const shipping = parseCents(form.get("shipping")) ?? 0;
  if (!uuid.test(id) || Number.isNaN(shipping) || !["pending", "paid", "later"].includes(payment_status) ||
      !["pending", "confirmed", "completed", "cancelled"].includes(status)) finish("invalid");

  const values = { status, payment_status, shipping_cents: shipping };
  if (form.has("product_refund")) {
    const refund = parseCents(form.get("product_refund")) ?? 0;
    if (Number.isNaN(refund) || refund > 99999999) finish("invalid");
    values.product_refund_cents = refund;
  }
  const hasGift = form.has("gift_product");
  if (hasGift) {
    const product = String(form.get("gift_product") ?? "").trim();
    const quantity = String(form.get("gift_quantity") ?? "");
    if (product && (product.length > 220 || !/^[1-9][0-9]{0,2}$/.test(quantity))) finish("invalid");
    values.gift_product = product || null;
    values.gift_quantity = product ? Number(quantity) : null;
  }
  let update = client.from("crm_orders").update(values).eq("id", id);
  if (hasGift) update = update.not("catalogue_request_id", "is", null);
  const { data, error } = await update.select("client_id").single();
  const result = error || !data ? "error" : "order";
  if (result === "order") {
    revalidatePath(path);
    revalidatePath(financePath);
  }
  const updated = result === "order" ? { updated: String(Date.now()) } : {};
  const filter = form.get("order_filter");
  if (["all", "pending", "processed"].includes(filter)) {
    const params = new URLSearchParams({ view: "orders", filter, result, ...updated });
    for (const key of ["from", "to"]) {
      const value = form.get(key);
      if (isDate(value)) params.set(key, value);
    }
    redirect(path + "?" + params);
  }
  if (data?.client_id) {
    redirect(path + "?" + new URLSearchParams({ view: "history", client: data.client_id, result, ...updated }));
  }
  finish(result);
}

export async function createOrderLink(form) {
  const client = await consultantClient();
  const id = form.get("client_id");
  const shipping = parseCents(form.get("shipping")) ?? 0;
  if (!uuid.test(id) || Number.isNaN(shipping)) return { error: "Vérifie les frais de livraison." };

  const { data: customer } = await client.from("crm_clients").select("email").eq("id", id).is("archived_at", null).maybeSingle();
  if (!customer?.email) return { error: "Ajoute l’e-mail du client à sa fiche avant de partager le bon." };
  const { data: seller } = await client.from("crm_seller_profiles").select("name").maybeSingle();
  if (!seller) return { error: "Enregistre d’abord tes coordonnées professionnelles." };

  const token = randomBytes(32).toString("base64url");
  const token_hash = createHash("sha256").update(token).digest("hex");
  const { error } = await client.from("crm_order_links").insert({
    token_hash, client_id: id, shipping_cents: shipping,
  });
  return error ? { error: "Le lien n’a pas pu être créé." } : { token };
}

export async function saveSeller(form) {
  const client = await consultantClient();
  const values = Object.fromEntries(sellerFields.map(([key]) => [key, String(form.get(key) ?? "").trim()]));
  if (!values.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) ||
      sellerFields.some(([key, , limit]) => values[key].length > limit)) finish("invalid");
  const order_prefix = String(form.get("order_prefix") ?? "").trim().toUpperCase();
  let result = "prefix_invalid";
  if (!order_prefix || validOrderPrefix(order_prefix)) {
    const { error } = await client.from("crm_seller_profiles").upsert({ ...values, order_prefix: order_prefix || null }, { onConflict: "owner_id" });
    result = error?.message === "Order prefix already reserved" ? "prefix_taken" : error ? "error" : "seller";
  }
  redirect(path + "?" + new URLSearchParams({ view: "settings", result }));
}

export async function createRegistrationLink() {
  const client = await consultantClient();
  const {data: seller} = await client.from("crm_seller_profiles").select("name").maybeSingle();
  if (!seller) return {error: "Enregistre d’abord tes coordonnées professionnelles dans les paramètres du CRM."};
  const token = randomBytes(32).toString("base64url");
  const token_hash = createHash("sha256").update(token).digest("hex");
  const {error} = await client.from("crm_registration_links").insert({token_hash});
  return error ? {error: "Le lien n’a pas pu être créé."} : {token};
}
