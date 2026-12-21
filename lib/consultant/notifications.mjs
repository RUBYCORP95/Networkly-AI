import { stockContacts } from "./stock-contacts.mjs";

export async function notificationFeed(db, userId, admin) {
  const stock = () => db.from("consultant_stock_requests")
    .select("id,owner_id,requester_id,created_at,status,quantity,consultant_stock_items(product_name)");
  const recent = query => query.order("created_at", { ascending: false }).limit(30);
  const sources = [
    recent(db.from("crm_orders").select("id,created_at,client_id,order_number,crm_clients(name)")
      .eq("owner_id", userId).eq("source", "client").neq("status", "cancelled")),
    recent(stock().eq("owner_id", userId).in("status", ["pending", "cancelled"])),
    recent(stock().eq("requester_id", userId).in("status", ["accepted", "declined"])),
  ];
  if (admin) sources.push(db.from("lead_team_memberships").select("user_id,applicant_name,updated_at")
    .eq("status", "pending").is("deletion_requested_at", null).order("updated_at", { ascending: false }).limit(30));

  const results = await Promise.all(sources);
  const [orders, incoming, replies, accounts = []] = results.map(result => result.data || []);
  const contacts = await stockContacts(db, incoming, userId);
  function stockDetail(row) {
    const product = row.quantity + " × " + (row.consultant_stock_items?.product_name || "Produit");
    if (row.owner_id !== userId) return product;
    const contact = contacts.get(row.requester_id);
    return [product, contact?.name || "Consultant TESAMI", contact?.phone || "Téléphone non renseigné"].join(" · ");
  }
  const labels = { pending: "Produit demandé", accepted: "Demande acceptée", declined: "Demande refusée", cancelled: "Demande annulée" };
  const items = [
    ...accounts.map(row => ({
      id: "account:" + row.user_id + ":" + row.updated_at, date: row.updated_at,
      title: "Compte consultant à valider", detail: row.applicant_name, href: "/admin/consultants",
    })),
    ...orders.map(row => ({
      id: "order:" + row.id, date: row.created_at, title: "Commande client " + (row.order_number || ""),
      detail: row.crm_clients?.name, href: "/consultant/clients?view=history&client=" + row.client_id,
    })),
    ...[...incoming, ...replies].map(row => ({
      id: "stock:" + row.id + ":" + row.status, date: row.created_at, title: labels[row.status],
      detail: stockDetail(row),
      href: "/consultant/stock-equipe", stock: true,
    })),
  ];
  return { userId, partial: results.some(result => !!result.error),
    items: items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)) };
}
