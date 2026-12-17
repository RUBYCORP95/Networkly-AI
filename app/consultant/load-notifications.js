"use server";

import { requireConsultant } from "../../lib/auth/consultant";
import { createServerSupabase } from "../../lib/supabase/server";
import { createAdminSupabase } from "../../lib/supabase/admin";
import { notificationFeed } from "../../lib/consultant/notifications.mjs";

export async function loadNotifications() {
  const access = await requireConsultant(await createServerSupabase());
  if (!access.ok) return null;
  return notificationFeed(createAdminSupabase(), access.user.id, access.profile.is_admin === true);
}
