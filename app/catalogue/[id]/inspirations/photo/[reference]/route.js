import { inspirationAccess, inspirationBucket, inspirationReference } from "../../../../../../lib/public-catalogue/inspirations";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request, { params }) {
  const { id, reference } = await params;
  if (!inspirationReference.test(reference)) return new Response(null, { status: 404, headers });
  const access = await inspirationAccess(id);
  if (!access?.unlocked) return new Response(null, { status: 404, headers });
  const { data, error } = await access.catalogue.db.storage.from(inspirationBucket).download("photos/" + reference + ".jpg");
  if (error) return new Response(null, { status: 404, headers });
  return new Response(data.stream(), { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
