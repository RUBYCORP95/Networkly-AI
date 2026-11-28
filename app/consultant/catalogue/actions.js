"use server";

import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { parseCents } from "../../../lib/crm/money.mjs";
import { readCatalogueContact, readCatalogueName } from "../../../lib/public-catalogue/model.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";

const path = "/consultant/catalogue";

export async function configureCatalogue(form) {
  const client = await createServerSupabase();
  const access = await requireConsultant(client);
  if (!access.ok) redirect("/");
  const { data: seller } = await client.from("crm_seller_profiles").select("owner_id").eq("owner_id", access.user.id).maybeSingle();
  if (!seller) redirect(path + "?result=seller");

  const db = createAdminSupabase();
  const id = access.user.id;
  const catalogue = db.from("public_catalogues");
  if (form.get("initialize") === "yes") {
    const name = readCatalogueName(form.get("catalogue_name") ?? "");
    if (name === null) redirect(path + "?result=name");
    const { error } = await catalogue.upsert({ owner_id: id, name }, { onConflict: "owner_id", ignoreDuplicates: true });
    redirect(path + (error ? "?result=failed" : "?result=saved"));
  }

  let changes;
  if (form.has("catalogue_name")) {
    const name = readCatalogueName(form.get("catalogue_name"));
    if (name === null) redirect(path + "?result=name");
    changes = { name };
  } else if (form.has("contact_email")) {
    changes = readCatalogueContact(form);
    if (!changes) redirect(path + "?result=contact");
  } else {
    const shipping = parseCents(form.get("shipping"));
    if (!Number.isSafeInteger(shipping)) redirect(path + "?result=invalid");
    changes = { shipping_cents: shipping };
  }
  const { data, error } = await catalogue.update(changes).eq("owner_id", id).select("id").maybeSingle();
  redirect(path + (error || !data ? "?result=failed" : "?result=saved"));
}
