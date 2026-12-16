"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActiveUser } from "../../../lib/auth/active-user";
import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { meetingPromoCode } from "../../../lib/crm/meeting-promo.mjs";
import { parseCents } from "../../../lib/crm/money.mjs";
import { categories } from "../../../lib/public-catalogue/model.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";
import { catalogueAdminUrl, imageUrl, isProductId, publicationRequirements, readCatalogueStock } from "./review.mjs";

async function admin() {
  const access = await requireActiveUser(await createServerSupabase());
  if (!access.ok || !access.profile.is_admin) redirect("/");
  return createAdminSupabase();
}

function done(result, product) {
  const qs = new URLSearchParams({ result });
  if (product) qs.set("product", product);
  redirect("/admin/catalogue?" + qs);
}

export async function saveProduct(form) {
  const db = await admin();
  const id = form.get("id");
  const action = form.get("operation");
  if ((id && !isProductId(id)) || !["draft", "publish"].includes(action)) {
    return { errors: ["La fiche est invalide."] };
  }

  const fields = { reference: 80, title: 180, format: 80, description: 3000,
    notes: 1000, photo_url: 1000, photo_alt: 200, source_note: 1000 };
  const product = Object.fromEntries(Object.keys(fields).map(key => [key, String(form.get(key) ?? "").trim()]));
  product.reference = product.reference.toUpperCase();
  product.category = String(form.get("category"));
  product.bottle = product.category === "parfums" ? String(form.get("bottle") ?? "") || null : null;
  product.unit_cents = parseCents(form.get("price"));
  product.available = form.get("available") === "on";
  product.visible = action === "publish";
  product.verified = product.visible;

  if (Object.entries(fields).some(([key, limit]) => product[key].length > limit) ||
      !Object.hasOwn(categories, product.category) || !product.reference || !product.title ||
      !Number.isSafeInteger(product.unit_cents) || ![null, "noir", "blanc", "mixte"].includes(product.bottle)) {
    return { errors: ["Vérifie la référence, le nom, la catégorie, le prix et la longueur des champs."] };
  }
  if (product.visible) {
    const errors = publicationRequirements(product);
    if (form.get("verified") !== "on") errors.push("Confirme la vérification du prix, du visuel et de ses droits d’utilisation.");
    if (errors.length) return { errors };
  } else if (product.photo_url && !imageUrl(product.photo_url)) {
    return { errors: ["L’adresse du visuel final doit être une URL HTTPS valide."] };
  }

  if (product.photo_url) product.photo_url = imageUrl(product.photo_url).href;

  const query = db.from("public_catalogue_products");
  const result = await (id ? query.update(product).eq("id", id) : query.insert(product)).select("id").maybeSingle();
  if (result.error?.code === "23505") return { errors: ["Cette référence est déjà utilisée."] };
  if (result.error || !result.data) return { errors: ["Enregistrement impossible. Réessaie dans un instant."] };
  return { id: result.data.id, result: product.visible ? "published" : "draft" };
}

export async function saveCatalogueStock(id, previousQuantity, params, form) {
  const db = await admin();
  if (!isProductId(id)) redirect("/admin/catalogue");

  const quantity = readCatalogueStock(form.get("stock_quantity"));
  const stockUrl = result => catalogueAdminUrl({ ...params, product: id, result }) + "#stock-commun";
  if (quantity === undefined) redirect(stockUrl("stock-invalid"));

  const change = db.from("public_catalogue_products").update({ stock_quantity: quantity }).eq("id", id);
  const current = previousQuantity === null
    ? change.is("stock_quantity", null)
    : change.eq("stock_quantity", previousQuantity);
  const { error, data } = await current.select("id").maybeSingle();
  if (error) redirect(stockUrl("stock-error"));
  revalidatePath("/admin/catalogue");
  redirect(stockUrl(data ? "stock-saved" : "stock-conflict"));
}

export async function savePromo(form) {
  const db = await admin();
  const code = meetingPromoCode(form.get("code"));
  const discount_bp = parseCents(form.get("discount"));
  if (!code || !Number.isInteger(discount_bp) || discount_bp < 1 || discount_bp > 10000) done("invalid");
  const { error } = await db.from("public_catalogue_promos").upsert({ code, discount_bp, active: form.get("active") === "on" });
  done(error ? "failed" : "saved");
}

export async function toggleCatalogue(form) {
  const db = await admin();
  const id = form.get("catalogue");
  const value = form.get("enabled");
  if (!hostUuid.test(id) || !["yes", "no"].includes(value)) done("invalid");
  const { error, data } = await db.from("public_catalogues").update({ enabled: value === "yes" }).eq("id", id)
    .select("id").maybeSingle();
  done(error || !data ? "failed" : "saved");
}
