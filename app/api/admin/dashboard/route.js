import { createAdminSupabase } from "../../../../lib/supabase/admin";
import { getConsultantAdmin } from "../../../admin/consultants/access";

export async function GET() {
  const { status } = await getConsultantAdmin();
  if (status !== 200) return Response.json({ error: "Accès administrateur requis" }, { status });

  const db = createAdminSupabase();
  const now = new Date();
  const monthStart = offset => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const [accounts, pricing, payments] = await Promise.all([
    db.from("profiles").select("id,plan,subscription_status,created_at").is("deletion_requested_at", null),
    db.from("app_settings").select("monthly_price,currency").eq("id", "main").single(),
    db.rpc("admin_billing_totals", { p_since: monthStart(-5).toISOString() }),
  ]);
  if (accounts.error || pricing.error || payments.error) {
    return Response.json({ error: "Indicateurs administratifs indisponibles." }, { status: 503 });
  }

  const profiles = accounts.data;
  const monthlyRevenue = new Map(payments.data.map(row => [row.month, Number(row.revenue)]));
  const months = Array.from({ length: 6 }, (_, index) => {
    const start = monthStart(index - 5);
    const end = monthStart(index - 4);
    const key = start.toISOString().slice(0, 10);
    return {
      key,
      label: start.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }),
      signups: profiles.filter(profile => {
        const created = new Date(profile.created_at);
        return created >= start && created < end;
      }).length,
      revenue: monthlyRevenue.get(key) ?? 0,
    };
  });

  const pro = profiles.filter(profile => profile.plan === "pro" && profile.subscription_status !== "grace_expired").length;
  return Response.json({
    stats: {
      users: profiles.length,
      pro,
      mrr: pro * Number(pricing.data.monthly_price ?? 0),
      past_due: profiles.filter(profile => profile.subscription_status === "past_due").length,
      new_users: months.at(-1).signups,
      revenue: months.reduce((total, month) => total + month.revenue, 0),
      currency: pricing.data.currency || "EUR",
    },
    months,
  });
}
