export const maxPaymentMethods = 50;
export const paymentLabelLimit = 50;
export const paymentUrlLimit = 500;

export function paymentLink(label, url) {
  if (typeof label !== "string" || typeof url !== "string") return null;
  label = label.trim();
  url = url.trim();
  if (!label || label.length > paymentLabelLimit || !url || url.length > paymentUrlLimit ||
      /\p{C}/u.test(label + url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return { label, url: parsed.href };
  } catch {
    return null;
  }
}

export const paymentTypes = {
  wero: { label: "Wero", instructions: "Numéro de téléphone ou identifiant Wero" },
  paypal: { label: "PayPal", instructions: "Adresse PayPal ou instructions" },
  stripe: { label: "Stripe", instructions: "Instructions de paiement" },
  transfer: { label: "Virement bancaire", instructions: "IBAN, BIC et titulaire du compte" },
  cash: { label: "Espèces", instructions: "Lieu ou modalités de remise" },
  cheque: { label: "Chèque", instructions: "Ordre et adresse de remise" },
  custom: { label: "Autre", instructions: "Coordonnées ou instructions de paiement" },
};

export function paymentMethod(entry, legacyIndex) {
  const { id = "legacy:" + legacyIndex, type = "custom", active = true, instructions = "", label, url = "" } = entry ?? {};
  if (typeof id !== "string" || !id || !Object.hasOwn(paymentTypes, type) ||
      typeof label !== "string" || !label.trim() || label.trim().length > paymentLabelLimit || /\p{C}/u.test(label) ||
      typeof instructions !== "string" || instructions.length > 2000 ||
      typeof url !== "string" || (url && !paymentLink(label, url)) || typeof active !== "boolean") return null;
  return { id, type, label: label.trim(), url: url ? paymentLink(label, url).url : "",
    instructions: instructions.trim(), active, default: active && entry.default === true };
}

export function configuredMethods(entries) {
  return Array.isArray(entries) ? entries.map(paymentMethod).filter(Boolean) : [];
}

export function orderPaymentMethods(entries, selected) {
  const available = configuredMethods(entries).filter(method => method.active);
  if (Array.isArray(selected)) return available.filter(method => selected.includes(method.id));
  const preferred = available.find(method => method.default);
  return preferred ? [preferred] : available;
}
