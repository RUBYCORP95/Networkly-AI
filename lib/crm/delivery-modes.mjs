import { parseCents } from "./money.mjs";

export const deliveryPath = "/consultant/modes-de-livraison";
export const deliveryTypes = {
  pickup: "Remise en main propre",
  home: "Livraison à domicile",
  relay: "Point relais",
  grouped: "Livraison groupée chez un hôte",
};

export function deliveryModes(saved) {
  return Object.entries(deliveryTypes).map(([id, label]) => {
    const row = saved?.find?.(entry => entry?.id === id);
    return { id, label: typeof row?.label === "string" && row.label.trim() ? row.label : label,
      cents: Number.isInteger(row?.cents) && row.cents >= 0 && row.cents <= 99999999 ? row.cents : 0,
      active: row?.active !== false };
  });
}

export function readDeliveryModes(form) {
  const modes = Object.keys(deliveryTypes).map(id => ({
    id, label: String(form.get(id + "_label") ?? "").trim(), cents: parseCents(form.get(id + "_fee")),
    active: form.has(id + "_active"),
  }));
  return modes.every(mode => mode.label && mode.label.length <= 80 && !/\p{C}/u.test(mode.label) &&
    Number.isInteger(mode.cents) && mode.cents >= 0 && mode.cents <= 99999999) ? modes : null;
}

export function chooseDeliveryMode(id, modes, previous) {
  if (id === "") return null;
  if (id && id === previous?.id) return previous;
  const mode = modes.find(row => row.id === id && row.active);
  return mode ? { id: mode.id, label: mode.label } : undefined;
}

export function deliveryLabel(order) {
  return order.delivery_method?.label ||
    (order.meeting_delivery_mode === "grouped" ? deliveryTypes.grouped :
      order.meeting_delivery_mode === "individual" || order.catalogue_request_id ? deliveryTypes.home : "");
}
