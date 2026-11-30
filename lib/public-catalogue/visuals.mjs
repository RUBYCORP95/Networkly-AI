import { normalizeSearch } from "./model.mjs";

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

const careCategoryScenes = { visage: "visage", corps: "corps", cheveux: "cheveux", solaires: "solaire" };
const careIngredientScenes = [
  ["calendula", /\bcalendula\b/],
  ["neem", /\bneem\b/],
  ["argan", /\bargan\b/],
  ["escargot", /\bescargot\b/],
  ["aloe", /\baloe vera\b/],
  ["avoine", /\bavoine\b/],
  ["lait", /\blait d['’ ]+anesse\b/],
  ["eau", /\b(?:acide hyaluronique|acide salicylique|micellaire|collagene|peptilux)\b/],
];

export function careScene({ category, title, photo_url }) {
  if (!Object.hasOwn(careCategoryScenes, category) || imageUrl(photo_url)?.hostname !== "cdn.shopify.com") return null;
  if (category === "solaires") return careCategoryScenes.solaires;
  const name = normalizeSearch(title);
  return careIngredientScenes.find(([, pattern]) => pattern.test(name))?.[0] ?? careCategoryScenes[category];
}
