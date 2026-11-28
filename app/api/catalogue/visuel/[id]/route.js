import { requireActiveUser } from "../../../../../lib/auth/active-user";
import { createAdminSupabase } from "../../../../../lib/supabase/admin";
import { createServerSupabase } from "../../../../../lib/supabase/server";
import { catalogueVisualBucket, catalogueVisualUrl } from "../../../../../lib/public-catalogue/visuals.mjs";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,17}$/.test(id)) return new Response(null, { status: 404 });

  const db = createAdminSupabase();
  const { data: product, error } = await db.from("public_catalogue_products")
    .select("visible,verified,photo_url,draft_photo_path").eq("id", id).maybeSingle();
  if (error || !product?.draft_photo_path) return new Response(null, { status: 404 });

  if (!product.visible || !product.verified || product.photo_url !== catalogueVisualUrl(id)) {
    const access = await requireActiveUser(await createServerSupabase());
    if (!access.ok || !access.profile.is_admin) return new Response(null, { status: 404 });
  }

  const { data } = await db.storage.from(catalogueVisualBucket).download(product.draft_photo_path);
  if (!data) return new Response(null, { status: 404 });

  return new Response(data, { headers: {
    "Content-Type": "image/webp",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
