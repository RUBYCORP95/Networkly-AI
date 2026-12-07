"use server";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createInspirationSession, inspirationCookie, inspirationSessionAge, validInspirationPassword, verifyInspirationPassword } from "../../../../lib/public-catalogue/inspiration-password.mjs";
import { inspirationAccess, inspirationsPath } from "../../../../lib/public-catalogue/inspirations";

export async function unlockInspirations(id, form) {
  const access = await inspirationAccess(id);
  if (!access) notFound();
  const path = inspirationsPath(id);
  const password = form.get("inspiration_password");
  if (!access.hash || !validInspirationPassword(password)) redirect(path + "?result=invalid");
  const { data: allowed, error } = await access.catalogue.db.rpc("consume_catalogue_inspiration_attempt", { target_catalogue: id });
  if (error) throw error;
  if (!allowed) redirect(path + "?result=limited");
  if (!await verifyInspirationPassword(password, access.hash)) redirect(path + "?result=invalid");
  (await cookies()).set(inspirationCookie, createInspirationSession(id, access.hash), {
    path, maxAge: inspirationSessionAge, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
  });
  redirect(path);
}

export async function lockInspirations(id) {
  if (!await inspirationAccess(id)) notFound();
  const path = inspirationsPath(id);
  (await cookies()).set(inspirationCookie, "", { path, maxAge: 0 });
  redirect(path);
}
