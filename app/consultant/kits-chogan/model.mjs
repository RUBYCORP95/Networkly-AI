export const path = "/consultant/kits-chogan";
export const maxPhoto = 500000;
export const validId = id => typeof id === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);

export function kitFields(form) {
  function field(key, max) {
    const raw = form.get(key);
    const value = typeof raw === "string" && raw.trim();
    return value && value.length <= max && !value.includes("\0") ? value : null;
  }
  const title = field("title", 90);
  const city = field("city", 80);
  const description = field("description", 2000);
  const price = field("price", 8);
  if (!title || !city || !description || !price || !/^\d{1,5}([.,]\d{1,2})?$/.test(price)) return null;
  const price_cents = Math.round(Number(price.replace(",", ".")) * 100);
  return price_cents > 0 ? { title, city, description, price_cents } : null;
}
