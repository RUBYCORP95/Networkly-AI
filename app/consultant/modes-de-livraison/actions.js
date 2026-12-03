"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { deliveryPath, readDeliveryModes } from "../../../lib/crm/delivery-modes.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";

export async function saveDeliveryModes(form) {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) redirect("/login?next=" + deliveryPath);
  const modes = readDeliveryModes(form);
  if (!modes) redirect(deliveryPath + "?result=invalid");
  const owner = access.user.id;
  const { data, error } = await db.from("crm_seller_profiles").select("delivery_modes").eq("owner_id", owner).maybeSingle();
  if (error || !data) redirect(deliveryPath + "?result=error");
  const current = JSON.stringify(data.delivery_modes);
  if (form.get("revision") !== current) redirect(deliveryPath + "?result=conflict");
  let query = db.from("crm_seller_profiles").update({ delivery_modes: modes }).eq("owner_id", owner);
  query = data.delivery_modes === null ? query.is("delivery_modes", null) : query.eq("delivery_modes", current);
  const saved = await query.select("owner_id").maybeSingle();
  if (saved.data) {
    revalidatePath(deliveryPath);
    revalidatePath("/consultant/clients");
  }
  const result = saved.error ? "error" : saved.data ? "saved" : "conflict";
  redirect(deliveryPath + "?" + new URLSearchParams({ result, updated: String(Date.now()) }));
}
