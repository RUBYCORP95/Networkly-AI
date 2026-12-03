import { createAdminSupabase } from "../supabase/admin.js";
import { productKey, productPeriod, productReport } from "./product-sales.mjs";

export async function loadProductSales(db, owner, params, clientId) {
  const period = productPeriod(params);
  const orders = [];
  if (!period.invalid) {
    const fields = "id,client_id,order_number,order_date,status,payment_status,items,total_cents,order_discount,product_refund_cents,gift_product,gift_quantity,crm_clients(name)";
    for (let from = 0; ; from += 300) {
      let query = db.from("crm_orders").select(fields).eq("owner_id", owner).eq("payment_status", "paid")
        .neq("status", "cancelled").lte("order_date", period.end);
      if (clientId) query = query.eq("client_id", clientId);
      if (period.start) query = query.gte("order_date", period.start);
      const { data, error } = await query.order("order_date", { ascending: false }).order("id").range(from, from + 299);
      if (error) throw error;
      orders.push(...data);
      if (data.length < 300) break;
    }
  }

  const references = [...new Set(orders.flatMap(order => (order.items ?? []).map(item => item.reference).filter(Boolean)))];
  const metadata = new Map();
  if (references.length) {
    // The global catalogue is server-only. No customer data leaves the ownership-scoped query above.
    const admin = createAdminSupabase();
    for (let start = 0; start < references.length; start += 100) {
      const { data, error } = await admin.from("public_catalogue_products").select("reference,format,category,photo_url")
        .in("reference", references.slice(start, start + 100));
      if (error) throw error;
      for (const product of data) metadata.set(productKey(product), {
        category: product.category, brand: "Chogan", photo: product.photo_url,
      });
    }
  }
  const filters = Object.fromEntries(["q", "brand", "category"].map(key =>
    [key, typeof params[key] === "string" ? params[key].slice(0, 180) : ""]));
  return { ...productReport(orders, { ...filters, purchased: Boolean(clientId) }, metadata), period, filters };
}
