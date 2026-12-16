import { createAdminSupabase } from "../../../../../lib/supabase/admin";
import { kitUser } from "../../access";
import { validId } from "../../model.mjs";

export async function GET(request, { params }) {
  const { id } = await params;
  if (!validId(id) || !(await kitUser())) return new Response(null, { status: 404 });
  const { data } = await createAdminSupabase().from("chogan_kits").select("photo").eq("id", id).maybeSingle();
  if (!data?.photo?.startsWith("\\x")) return new Response(null, { status: 404 });
  return new Response(Buffer.from(data.photo.slice(2), "hex"), { headers: {
    "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
