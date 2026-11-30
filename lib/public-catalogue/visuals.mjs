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

const ingredientScenes = [
  ["calendula", /\bcalendula\b/],
  ["neem", /\bneem\b/],
  ["argan", /\bargan\b/],
  ["escargot", /\bescargot\b/],
  ["aloe", /\baloe vera\b/],
  ["avoine", /\bavoine\b/],
  ["lait", /\blait d['’ ]+anesse\b/],
  ["eau", /\b(?:acide hyaluronique|acide salicylique|micellaire|collagene|peptilux)\b/],
];

const productScenes = {
  visage: ["visage", ingredientScenes],
  corps: ["corps", ingredientScenes],
  cheveux: ["cheveux", ingredientScenes],
  solaires: ["solaire", []],
  "bien-etre": ["bien-etre", ingredientScenes],
  hygiene: ["hygiene", [
    ["dents", /\b(?:dentifrice|dentifrices|buccal|buccale|dents|dentaire)\b/],
    ...ingredientScenes,
    ["bain", /\b(?:savon|douche|bain)\b/],
  ]],
  maquillage: ["teint", [
    ["teint", /\b(?:correcteur|concealer)\b/],
    ["levres", /\b(?:levres|lip|lipstick|gloss)\b/],
    ["yeux", /\b(?:cils|yeux|mascara|eye|liner|paupieres|sourcils|kajal)\b/],
    ["ongles", /\b(?:ongles|vernis|manucure)\b/],
  ]],
  entretien: ["entretien", [
    ["lessive", /\b(?:lessive|linge|assouplissant|textiles?)\b/],
  ]],
  ambiance: ["ambiance", [
    ["ambiance-florale", /\b(?:fleur[s]?|flower|floral|rose|ylang|lavande|jardin|garden)\b/],
  ]],
  parfums: ["parfum", [
    ["parfum-frais", /\b(?:agrumes|bergamote|citron|mandarine|pamplemousse|eau de mer|notes aquatiques)\b/],
    ["parfum-floral", /\b(?:jasmin|rose|violette|iris|lys|fleurs?|pivoine|muguet)\b/],
    ["parfum-boise", /\b(?:santal|cedre|vetiver|bois|cuir|ambre|encens)\b/],
  ]],
};

export function cataloguePhotoScene({ category, title, notes, photo_url }) {
  if (!Object.hasOwn(productScenes, category) || imageUrl(photo_url)?.hostname !== "cdn.shopify.com") return null;
  const [fallback, options] = productScenes[category];
  const text = normalizeSearch(category === "parfums" ? notes ?? "" : title);
  return options.find(([, pattern]) => pattern.test(text))?.[0] ?? fallback;
}
