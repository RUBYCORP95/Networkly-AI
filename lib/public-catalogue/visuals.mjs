export const catalogueVisualBucket = "catalogue-draft-visuals";

export function catalogueVisualPath(id) {
  return "/api/catalogue/visuel/" + id;
}

export function catalogueVisualUrl(id) {
  return "https://app.tesami.fr" + catalogueVisualPath(id);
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
