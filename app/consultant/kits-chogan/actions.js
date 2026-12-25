"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { kitUser } from "./access";
import { kitFields, maxPhoto, path, validId } from "./model.mjs";

export async function publish(form) {
  const user = await kitUser();
  if (!user?.email || form.get("consent") !== "on") return "Confirme le partage de ton e-mail de contact.";
  const fields = kitFields(form);
  if (!fields) return "Vérifie le titre, la ville, la description et le prix (0,01 à 99 999,99 €).";
  const photo = form.get("photo");
  const invalid = "Choisis une autre photo du kit.";
  if (!(photo instanceof File) || photo.type !== "image/jpeg" || photo.size > maxPhoto) return invalid;
  const bytes = Buffer.from(await photo.arrayBuffer());
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return invalid;
  const { error } = await createAdminSupabase().from("chogan_kits").insert({
    ...fields, owner_id: user.id, contact_email: user.email, photo: "\\x" + bytes.toString("hex"),
  });
  if (error) return "Publication impossible pour le moment. Réessaie dans quelques instants.";
  revalidatePath(path);
  return null;
}

export async function withdraw(form) {
  const user = await kitUser();
  const id = form.get("id");
  if (!user || !validId(id)) redirect(path);
  const { data, error } = await createAdminSupabase().from("chogan_kits").delete()
    .eq("id", id).eq("owner_id", user.id).select("id").maybeSingle();
  revalidatePath(path);
  redirect(path + "?mine=1&result=" + (error || !data ? "failed" : "removed"));
}
