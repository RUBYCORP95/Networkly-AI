import { deliveryModes, deliveryTypes } from "../crm/delivery-modes.mjs";
import { configuredMethods } from "../crm/payment-links.mjs";

export function catalogueCheckoutOptions(seller, fallbackShipping) {
  const saved = seller.delivery_modes;
  const deliveries = saved === null ? [{ id: "home", label: deliveryTypes.home, cents: fallbackShipping }] :
    deliveryModes(saved).filter(mode => mode.active && saved?.some(row => row?.id === mode.id));
  const payments = configuredMethods(seller.payment_links)
    .filter(method => method.active)
    .map(({ id, label, url, default: preferred }) => ({ id, label, hasLink: Boolean(url), preferred }));
  return { deliveries: deliveries.map(({ id, label, cents }) => ({ id, label, cents })), payments };
}
