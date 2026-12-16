import { imageUrl, importedPhoto } from "../../../lib/public-catalogue/visuals.mjs";
export { imageUrl, importedPhoto } from "../../../lib/public-catalogue/visuals.mjs";

export function isProductId(value) {
  return typeof value === "string" && /^[1-9][0-9]{0,17}$/.test(value);
}

export const maxCatalogueStock = 2147483647;

export function readCatalogueStock(value) {
  if (value === "") return null;
  if (typeof value !== "string" || !/^[0-9]{1,10}$/.test(value)) return undefined;
  const quantity = Number(value);
  return quantity <= maxCatalogueStock ? quantity : undefined;
}

export function publicationRequirements(product) {
  const missing = [];
  const photo = imageUrl(product.photo_url)?.href;
  if (!photo) missing.push("Choisis un visuel autorisé avec une adresse HTTPS.");
  if (!product.source_note) missing.push("Renseigne la source du visuel et ses droits d’utilisation.");
  const supplierPhoto = /^Tarif et disponibilité · https:\/\/parfum-inspiration\.com\/products\/[a-z0-9-]+$/m.test(product.source_note) &&
    photo === importedPhoto(product.source_note);
  if (product.category === "parfums" && !supplierPhoto) {
    if (!product.bottle) missing.push("Indique le flacon du parfum.");
    if (!product.notes) missing.push("Renseigne les notes olfactives officielles.");
  }
  return missing;
}

export function catalogueAdminUrl(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  return "/admin/catalogue" + (search.size ? "?" + search : "");
}
