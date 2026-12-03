import { requireConsultant } from "../../../../lib/auth/consultant";
import { createServerSupabase } from "../../../../lib/supabase/server";
import { loadProductSales } from "../../../../lib/crm/product-sales-data";
import { productExcel, productPdf } from "../../../../lib/crm/product-sales-exports";

export async function GET(request) {
  const db = await createServerSupabase();
  const access = await requireConsultant(db);
  if (!access.ok) return new Response(null, { status: access.status });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  if (!["xlsx", "pdf"].includes(params.format)) return new Response("Format invalide.", { status: 400 });
  try {
    const report = await loadProductSales(db, access.user.id, params);
    if (report.period.invalid) return new Response("Période invalide.", { status: 400 });
    const body = params.format === "xlsx" ? productExcel(report) : await productPdf(report);
    return new Response(body, {
      headers: {
        "Content-Type": params.format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
        "Content-Disposition": 'attachment; filename="tesami-produits-vendus.' + params.format + '"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Product sales export:", error.message);
    return new Response("L’export est temporairement indisponible.", { status: 500 });
  }
}
