"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireConsultant } from "../../../lib/auth/consultant";
import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { createAdminSupabase } from "../../../lib/supabase/admin";
import { createServerSupabase } from "../../../lib/supabase/server";

const path = "/consultant/stock-equipe";

async function consultantStock() {
  const access = await requireConsultant(await createServerSupabase());
  if (!access.ok) redirect(access.status === 401 ? "/login?next=" + path : "/");
  return { db: createAdminSupabase(), userId: access.user.id };
}

function finish(result, section) {
  revalidatePath(path);
  redirect(path + "?" + new URLSearchParams({ result, section }) + "#" + section);
}

function field(form, name, max) {
  const value = form.get(name);
  if (typeof value !== "string" || value.trim().length > max) return null;
  return value.trim();
}

function integer(value, min, max) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

export async function addStockItem(form) {
  const { db, userId } = await consultantStock();
  const id = form.get("id");
  const name = field(form, "product_name", 120);
  const reference = field(form, "reference", 80);
  const quantity = integer(form.get("quantity"), 0, 9999999);
  if (typeof id !== "string" || !hostUuid.test(id) || !name || reference === null || quantity === null) {
    finish("invalid", "mon-stock");
  }

  const { error } = await db.from("consultant_stock_items").upsert({
    id, owner_id: userId, product_name: name, reference, quantity, shared: form.get("shared") === "on",
  }, { onConflict: "id", ignoreDuplicates: true });
  finish(error ? "error" : "saved", "mon-stock");
}

export async function saveStockRows(rows) {
  const { db, userId } = await consultantStock();
  if (!Array.isArray(rows) || !rows.length || rows.length > 50) return [];
  const saved = [];
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(rows.slice(i, i + 5).map(async row => {
      const { id, quantity, shared, revision } = row ?? {};
      if (typeof id !== "string" || !hostUuid.test(id) || typeof shared !== "boolean" ||
          !Number.isInteger(quantity) || quantity < 0 || quantity > 9999999 ||
          !Number.isInteger(revision) || revision < 1 || revision > 2147483646) return;
      const { data, error } = await db.from("consultant_stock_items")
        .update({ quantity, shared, revision: revision + 1 })
        .eq("id", id).eq("owner_id", userId).eq("revision", revision)
        .select("id").maybeSingle();
      if (!error && data) saved.push(id);
    }));
  }
  return saved;
}

export async function requestStockItem(_previous, form) {
  const { db, userId } = await consultantStock();
  const id = form.get("id");
  const quantity = integer(form.get("quantity"), 1, 9999999);
  const message = field(form, "message", 500);
  if (typeof id !== "string" || !hostUuid.test(id) || quantity === null || message === null) {
    return "invalid";
  }

  const { data, error } = await db.rpc("request_consultant_stock", {
    requester: userId, item_id: id, requested_quantity: quantity, request_message: message,
  });
  const result = error || !["requested", "duplicate", "unavailable"].includes(data) ? "error" : data;
  if (result === "requested" || result === "duplicate") revalidatePath(path);
  return result;
}

export async function resolveStockRequest(status, form) {
  const { db, userId } = await consultantStock();
  const id = form.get("id");
  const response = status === "cancelled" ? "" : field(form, "response", 500);
  if (typeof id !== "string" || !hostUuid.test(id) ||
      !["accepted", "declined", "cancelled"].includes(status) || response === null) {
    finish("invalid", "demandes");
  }

  const participant = status === "cancelled" ? "requester_id" : "owner_id";
  const { data, error } = await db.from("consultant_stock_requests").update({ status, response })
    .eq("id", id).eq(participant, userId).eq("status", "pending").select("id").maybeSingle();
  finish(error ? "error" : data ? "resolved" : "conflict", "demandes");
}
