export const catalogueVisualBucket = "catalogue-draft-visuals";

export function catalogueVisualPath(id) {
  return "/api/catalogue/visuel/" + id;
}

export function catalogueVisualUrl(id) {
  return "https://app.tesami.fr" + catalogueVisualPath(id);
}
