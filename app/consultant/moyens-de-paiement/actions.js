"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { configuredMethods, maxPaymentMethods, paymentMethod } from "../../../lib/crm/payment-links.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";

const path = "/consultant/moyens-de-paiement";

export async function saveMethods(form) {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) redirect("/login?next=" + path);
  const { data: seller, error } = await db.from("crm_seller_profiles").select("payment_links")
    .eq("owner_id", access.user.id).maybeSingle();
  if (error || !seller) redirect(path + "?result=error");
  const current = JSON.stringify(seller.payment_links);
  if (createHash("sha256").update(current).digest("hex") !== form.get("revision")) redirect(path + "?result=conflict");
  let rows;
  try { rows = JSON.parse(form.get("methods")); } catch { redirect(path + "?result=invalid"); }
  if (!Array.isArray(rows) || rows.length > maxPaymentMethods) redirect(path + "?result=invalid");
  const existing = new Set(configuredMethods(seller.payment_links).map(method => method.id));
  const methods = rows.map(row => row && paymentMethod({
    ...row, id: existing.has(row.id) ? row.id : randomUUID(),
  }));
  if (methods.some(method => !method) || new Set(methods.map(method => method.id)).size !== methods.length ||
      methods.filter(method => method.default).length > 1) redirect(path + "?result=invalid");
  let update = db.from("crm_seller_profiles").update({ payment_links: methods }).eq("owner_id", access.user.id);
  update = seller.payment_links == null ? update.is("payment_links", null) : update.eq("payment_links", current);
  const saved = await update.select("owner_id").maybeSingle();
  if (saved.data) {
    revalidatePath(path);
    revalidatePath("/consultant/clients");
  }
  const result = saved.error ? "error" : saved.data ? "saved" : "conflict";
  const query = new URLSearchParams({ result, ...(saved.data && { updated: String(Date.now()) }) });
  redirect(path + "?" + query);
}
