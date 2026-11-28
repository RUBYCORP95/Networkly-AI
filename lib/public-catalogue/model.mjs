export const defaultCatalogueName = "TESAMI";
export const maxCatalogueNameLength = 40;

export function readCatalogueName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name.length > maxCatalogueNameLength || /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(name)) return null;
  return name || defaultCatalogueName;
}

export function catalogueContact(config, seller) {
  return {
    business: config.contact_business ?? seller.business,
    email: config.contact_email ?? seller.email,
    phone: config.contact_phone ?? seller.phone,
  };
}

export function readCatalogueContact(form) {
  const limits = { contact_business: 120, contact_email: 254, contact_phone: 40 };
  const contact = {};
  for (const [key, limit] of Object.entries(limits)) {
    const raw = form.get(key);
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (value.length > limit || /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) return null;
    contact[key] = value;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.contact_email)) return null;
  if (contact.contact_phone &&
      (!/^\+?[0-9(). -]+$/.test(contact.contact_phone) || !/[0-9]/.test(contact.contact_phone))) return null;
  return contact;
}

export const categories = {
  parfums: "Parfums Olfazeta", visage: "Soins visage", corps: "Soins corps", cheveux: "Soins cheveux",
  maquillage: "Maquillage LOLÛM", entretien: "Entretien Brilhome", ambiance: "Parfums d’ambiance",
  "bien-etre": "Bien-être", hygiene: "Hygiène", solaires: "Solaires",
};

export function readCart(input) {
  if (!Array.isArray(input) || !input.length || input.length > 20) return null;
  const cart = input.map(line => ({ id: line?.id, quantity: line?.quantity }));
  if (cart.some(line => typeof line.id !== "string" || !/^[1-9][0-9]{0,17}$/.test(line.id) ||
      !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 999) ||
      new Set(cart.map(line => line.id)).size !== cart.length) return null;
  return cart;
}

export function normalizeSearch(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
