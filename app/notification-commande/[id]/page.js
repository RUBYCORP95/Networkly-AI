import { notFound, redirect } from "next/navigation";
import { createServerSupabase } from "../../../lib/supabase/server";
import { requireConsultant } from "../../../lib/auth/consultant";
import { hostUuid } from "../../../lib/crm/hosts.mjs";

export default async function NotificationOrderPage({ params }) {
  const { id } = await params;
  if (!hostUuid.test(id)) notFound();
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (access.status === 401) redirect("/login?next=" + encodeURIComponent("/notification-commande/" + id));
  if (!access.ok) redirect("/");
  redirect("/consultant/clients?view=orders&order=" + id + "#" + id);
}
