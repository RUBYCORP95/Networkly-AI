import { parseCents } from "./money.mjs";

export const deliveryPath = "/consultant/modes-de-livraison";
export const deliveryTypes = {
  pickup: "Remise en main propre",
  home: "Livraison à domicile",
  relay: "Point relais",
  grouped: "Livraison groupée chez un hôte",
};

export const maxCustomDeliveryModes = 20;
const customId = /^custom-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export const isCustomDeliveryMode = id => typeof id === "string" && customId.test(id);

function validMode(mode) {
  return typeof mode.label === "string" && Boolean(mode.label.trim()) && mode.label.length <= 80 &&
    !/\p{C}/u.test(mode.label) && Number.isInteger(mode.cents) && mode.cents >= 0 && mode.cents <= 99999999;
}

export function deliveryModes(saved) {
  const rows = new Map((Array.isArray(saved) ? saved : []).filter(row => row?.id).map(row => [row.id, row]));
  const defaults = Object.entries(deliveryTypes).map(([id, label]) => {
    const row = rows.get(id);
    return row && validMode(row) ? { ...row, active: row.active !== false } : { id, label, cents: 0, active: true };
  });
  const custom = [...rows.values()].filter(row => isCustomDeliveryMode(row.id) && validMode(row))
    .map(row => ({ id: row.id, label: row.label, cents: row.cents, active: row.active !== false }));
  return [...defaults, ...custom];
}

export function readDeliveryModes(form) {
  const custom = form.getAll("custom_id");
  if (custom.length > maxCustomDeliveryModes ||
      new Set(custom).size !== custom.length || !custom.every(isCustomDeliveryMode)) return null;
  const modes = [...Object.keys(deliveryTypes), ...custom].map(id => ({
    id, label: String(form.get(id + "_label") ?? "").trim(), cents: parseCents(form.get(id + "_fee")),
    active: form.has(id + "_active"),
  }));
  return modes.every(validMode) ? modes : null;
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
