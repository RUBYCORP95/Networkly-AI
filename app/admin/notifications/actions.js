"use server";

import { redirect } from "next/navigation";
import { getConsultantAdmin } from "../consultants/access";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { hostUuid } from "../../../lib/crm/hosts.mjs";

const path = "/admin/notifications";

export async function retryNotificationEmail(form) {
  const { status } = await getConsultantAdmin();
  if (status !== 200) redirect("/");
  const id = String(form.get("id") ?? "");
  if (!hostUuid.test(id)) redirect(path + "?result=invalid");
  const { error, data } = await createAdminSupabase().from("notification_emails")
    .update({ state: "queued", attempts: 0, next_at: new Date().toISOString() })
    .eq("state", "failed").eq("id", id).select("id").maybeSingle();
  redirect(path + "?result=" + (!error && data ? "queued" : "failed"));
}

export async function publishAnnouncement(form) {
  const { status } = await getConsultantAdmin();
  if (status !== 200) redirect("/");
  const target = String(form.get("consultant") ?? "").trim();
  const heading = String(form.get("heading") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const event = String(form.get("event") ?? "");
  if ((target && !hostUuid.test(target)) || !hostUuid.test(event) ||
    !heading || heading.length > 120 || !body || body.length > 2000) redirect(path + "?result=invalid");
  const { error, data } = await createAdminSupabase().rpc("publish_consultant_announcement", {
    target: target || null, heading, body, send_email: form.has("email"), event_id: event,
  });
  redirect(path + "?result=" + (error ? "failed" : data > 0 ? "published" : "noRecipient"));
}
