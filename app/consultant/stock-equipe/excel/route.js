import { NextResponse } from "next/server";
import { requireConsultant } from "../../../../lib/auth/consultant";
import { maxStockExcelBytes, readStockExcel, StockExcelError, stockExcel } from "../../../../lib/consultant/stock-excel.mjs";
import { createAdminSupabase } from "../../../../lib/supabase/admin";
import { createServerSupabase } from "../../../../lib/supabase/server";
import { loadRows, resolveStockOwners } from "../queries.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const path = "/consultant/stock-equipe";
const noStore = { "Cache-Control": "private, no-store" };
const files = {
  template: "modele-stock-tesami.xlsx",
  mine: "mon-stock-tesami.xlsx",
  team: "stock-total-equipe-tesami.xlsx",
};
const importErrors = {
  stock_import_catalogue: "excel-catalogue",
  stock_import_ambiguous: "excel-ambiguous",
  stock_import_duplicate: "excel-duplicate",
  stock_import_invalid: "excel-row",
};

function redirectTo(request, target) {
  return NextResponse.redirect(new URL(target, request.url), { status: 303, headers: noStore });
}

function redirectAccess(request, access) {
  return redirectTo(request, access.status === 401 ? "/login?next=" + path : "/");
}

function finish(request, result, details = {}) {
  const query = new URLSearchParams({ result, section: "mon-stock" });
  for (const [key, value] of Object.entries(details)) {
    if (/^\d{1,4}$/.test(String(value))) query.set(key, value);
  }
  return redirectTo(request, path + "?" + query + "#mon-stock");
}

export async function GET(request) {
  const access = await requireConsultant(await createServerSupabase());
  if (!access.ok) return redirectAccess(request, access);
  const kind = request.nextUrl.searchParams.get("export");
  if (!Object.hasOwn(files, kind)) return redirectTo(request, path);

  const db = createAdminSupabase();
  let rows;
  if (kind === "template") {
    rows = await loadRows(() => db.from("public_catalogue_products").select("reference,title,format")
      .eq("visible", true).eq("verified", true).order("reference").order("id"));
  } else {
    rows = kind === "mine"
      ? await loadRows(() => db.from("consultant_stock_items").select("product_name,reference,quantity,shared")
        .eq("owner_id", access.user.id).order("product_name").order("id"))
      : await loadRows(() => db.from("consultant_team_stock").select("product_name,reference,quantity,owner_id,owner_name")
        .order("product_name").order("id"));
    if (kind === "team" && rows) rows = await resolveStockOwners(db, rows);
  }
  if (!rows) return NextResponse.json({ error: "L’export est temporairement indisponible." }, { status: 503, headers: noStore });
  return new Response(stockExcel(kind, rows), { headers: {
    ...noStore,
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${files[kind]}"`,
  } });
}

export async function POST(request) {
  const access = await requireConsultant(await createServerSupabase());
  if (!access.ok) return redirectAccess(request, access);
  const origin = request.headers.get("origin");
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response(null, { status: 403, headers: noStore });
  }
  if (Number(request.headers.get("content-length")) > maxStockExcelBytes + 64 * 1024) {
    return finish(request, "excel-size");
  }

  let entries;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || !/\.(xlsx|numbers)$/i.test(file.name)) {
      return finish(request, "excel-file");
    }
    if (file.size > maxStockExcelBytes) return finish(request, "excel-size");
    entries = await readStockExcel(new Uint8Array(await file.arrayBuffer()), file.name.toLowerCase().endsWith(".numbers"));
  } catch (error) {
    return error instanceof StockExcelError ? finish(request, error.code, { line: error.line })
      : finish(request, "excel-file");
  }

  const { data, error } = await createAdminSupabase().rpc("import_consultant_stock", {
    actor: access.user.id,
    entries,
  });
  if (error) return finish(request, importErrors[error.message] || "excel-error", { line: error.details });
  if (request.headers.get("accept") === "application/json") {
    return NextResponse.json({ skipped: [], ...data }, { headers: noStore });
  }
  if (data.skipped?.length) {
    return finish(request, "excel-skipped", { line: data.skipped[0].line, skipped: data.skipped.length });
  }
  return finish(request, "excel-saved", { added: data.added, changed: data.changed, unchanged: data.unchanged });
}

