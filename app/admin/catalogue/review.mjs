export function isProductId(value) {
  return typeof value === "string" && /^[1-9][0-9]{0,17}$/.test(value);
}

export function imageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function importedPhoto(sourceNote) {
  const entry = sourceNote?.match(/^Visuel source · (https:\/\/\S+)$/m)?.[1];
  const url = imageUrl(entry);
  return url?.hostname === "cdn.shopify.com" ? url.href : null;
}

export function publicationRequirements(product) {
  const missing = [];
  if (!imageUrl(product.photo_url)) missing.push("Choisis un visuel autorisé avec une adresse HTTPS.");
  if (!product.source_note) missing.push("Renseigne la source du visuel et ses droits d’utilisation.");
  if (product.category === "parfums" && !product.bottle) missing.push("Indique le flacon du parfum.");
  if (product.category === "parfums" && !product.notes) missing.push("Renseigne les notes olfactives officielles.");
  return missing;
}

export function catalogueAdminUrl(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  return "/admin/catalogue" + (search.size ? "?" + search : "");
}
