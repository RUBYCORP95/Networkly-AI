import { requireConsultant } from "../../../lib/auth/consultant";
import { createServerSupabase } from "../../../lib/supabase/server";

export async function kitUser() {
  const access = await requireConsultant(await createServerSupabase());
  return access.ok && access.profile.account_status !== "suspended" ? access.user : null;
}
