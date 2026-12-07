import { cookies } from "next/headers";
import { inspirationCookie, validInspirationSession } from "./inspiration-password.mjs";
import { cataloguePath, publicCatalogue } from "./server";

export const inspirationBucket = "catalogue-inspirations";
export const inspirationReference = /^\d{2,3}[MUW]?$/;

export function inspirationsPath(id) {
  return cataloguePath(id) + "/inspirations";
}

export async function inspirationAccess(id) {
  const catalogue = await publicCatalogue(id);
  if (!catalogue) return null;
  const { data, error } = await catalogue.db.from("catalogue_inspiration_access")
    .select("password_hash").eq("catalogue_id", id).maybeSingle();
  if (error && !["42P01", "PGRST205"].includes(error.code)) throw error;
  const hash = data?.password_hash;
  const session = (await cookies()).get(inspirationCookie)?.value;
  return { catalogue, hash, unlocked: validInspirationSession(session, id, hash) };
}
