"use server";

import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { meetingPromoCode } from "../../../lib/crm/meeting-promo.mjs";
import { parseCents } from "../../../lib/crm/money.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";

const path = "/consultant/codes-promo";

async function promoContext() {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) redirect(access.status === 401 ? "/login?next=" + path : "/");
  return { db, owner: access.user.id };
}

function finish(result) {
  redirect(path + "?result=" + result);
}

export async function createCataloguePromo(form) {
  const { db } = await promoContext();
  const code = meetingPromoCode(form.get("code"));
  const type = form.get("type");
  const discount = type === "discount" ? parseCents(form.get("discount_percent")) : null;
  const minimum = parseCents(form.get("min_subtotal")) ?? 0;
  const product = form.get("product_id") || null;
  const qualifyingProduct = type === "gift" ? form.get("qualifying_product_id") || null : null;
  if (!code || !["discount", "gift"].includes(type) ||
      (type === "discount" && (!Number.isInteger(discount) || discount < 1 || discount > 10000)) ||
      (type === "gift" && !product) ||
      !Number.isInteger(minimum) || minimum > 99999999) finish("invalid");

  const ids = [...new Set([product, qualifyingProduct].filter(Boolean))];
  if (ids.some(id => typeof id !== "string" || !/^[1-9][0-9]{0,17}$/.test(id))) finish("invalid");
  if (ids.length) {
    const { data, error } = await createAdminSupabase().from("public_catalogue_products").select("id")
      .in("id", ids).eq("visible", true).eq("verified", true).eq("stock_available", true);
    if (error) finish("error");
    if (data.length !== ids.length) finish("product");
  }

  const { error } = await db.from("crm_catalogue_promos").insert({
    code, discount_bp: discount, min_subtotal_cents: minimum, product_id: product,
    qualifying_product_id: qualifyingProduct,
  });
  finish(error?.code === "23505" ? "duplicate" : error?.code === "23503" ? "catalogue" : error ? "error" : "saved");
}

export async function setCataloguePromoActive(form) {
  const { db, owner } = await promoContext();
  const code = meetingPromoCode(form.get("code"));
  const active = form.get("active");
  if (!code || !["true", "false"].includes(active)) finish("invalid");
  const { data, error } = await db.from("crm_catalogue_promos").update({ active: active === "true" })
    .eq("owner_id", owner).eq("code", code).select("code").maybeSingle();
  finish(error || !data ? "error" : active === "true" ? "enabled" : "disabled");
}
