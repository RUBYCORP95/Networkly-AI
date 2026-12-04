"use server";

import { revalidatePath } from "next/cache";
import { requireConsultant } from "../../../lib/auth/consultant";
import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { emailPreferences } from "../../../lib/notifications/categories.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";

export async function changeNotification(id, operation) {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) return false;
  const now = new Date().toISOString();
  const changes = {
    read: { is_read: true, read_at: now }, unread: { is_read: false, read_at: null },
    remove: { deleted_at: now }, all: { is_read: true, read_at: now },
  };
  if (!Object.hasOwn(changes, operation) || (operation !== "all" && !hostUuid.test(id ?? ""))) return false;
  const query = db.from("notifications").update(changes[operation]).eq("consultant_id", access.user.id).is("deleted_at", null);
  const { error } = await (operation === "all" ? query.eq("is_read", false) : query.eq("id", id));
  if (!error) revalidatePath("/consultant/notifications");
  return !error;
}

export async function saveNotificationPreferences(_previous, form) {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) return "Accès indisponible.";
  const { error } = await db.from("notification_email_preferences").upsert(
    Object.keys(emailPreferences).map(type => ({ consultant_id: access.user.id, type, enabled: form.has(type) })),
  );
  return error ? "Enregistrement impossible." : "Préférences enregistrées.";
}
