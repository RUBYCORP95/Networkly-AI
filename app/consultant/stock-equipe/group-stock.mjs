export function groupStock(products) {
  const groups = new Map();
  for (const offer of products) {
    const reference = offer.reference?.trim().toUpperCase();
    // A name alone cannot distinguish formats or variants.
    const key = reference ? "ref:" + reference : "id:" + offer.id;
    if (!groups.has(key)) {
      groups.set(key, {
        id: key, product_name: offer.product_name, reference: offer.reference,
        category: offer.category, photo: offer.photo, quantity: 0, offers: [],
      });
    }
    const group = groups.get(key);
    group.quantity += offer.quantity;
    group.offers.push(offer);
    group.photo ||= offer.photo;
  }
  return [...groups.values()];
}
