import { randomUUID } from "node:crypto";
import { getConsultantAdmin } from "../../../admin/consultants/access";
import { createAdminSupabase } from "../../../../lib/supabase/admin";
import {
  endSubscription, previewConsultant, readConsultant, removeConsultantObjects, removeConsultantSectors, unwrap, uuid,
} from "../../../../lib/admin/consultant-deletion";

export const maxDuration = 60;

function reply(payload, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request) {
  const { status, actor } = await getConsultantAdmin();
  if (status !== 200) return reply({ error: "Accès administrateur requis." }, status);
  const id = new URL(request.url).searchParams.get("id");
  if (!uuid.test(id ?? "") || id === actor) return reply({ error: "Compte invalide." }, 400);
  try {
    const db = createAdminSupabase();
    const [preview, job] = await Promise.all([
      previewConsultant(db, id),
      db.from("consultant_deletions").select("result,failed_step").eq("account_id", id).maybeSingle(),
    ]);
    if (!preview) return reply({ error: "Compte indisponible ou protégé." }, 404);
    const attempt = unwrap(job);
    return reply({ ...preview, sheetReviewRequired: attempt?.result === "failed" && attempt.failed_step === "sheets" });
  } catch {
    return reply({ error: "Impossible de vérifier les données du consultant." }, 502);
  }
}

const errors = {
  identity: "Le compte a changé ou est protégé. Actualisez la page.",
  busy: "Une suppression est déjà en cours. Consultez l’historique avant de réessayer.",
  claim: "La suppression n’a pas pu démarrer. Les dépendances du compte doivent être vérifiées.",
  subscription: "La clôture de l’abonnement n’a pas pu être confirmée. Reprenez le traitement depuis l’historique.",
  sheets: "L’annuaire Google Sheets doit être vérifié avant de reprendre le traitement.",
  storage: "Les fichiers du consultant n’ont pas tous pu être supprimés. Reprenez le traitement depuis l’historique.",
  finish: "La suppression du compte reste à finaliser. Reprenez le traitement depuis l’historique.",
};

export async function POST(request) {
  const { status, actor } = await getConsultantAdmin();
  if (status !== 200) return reply({ error: "Accès administrateur requis." }, status);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return reply({ error: "Confirmation invalide." }, 400);
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string" || !uuid.test(body.id) || typeof body.email !== "string" ||
      body.email.length > 320 || body.confirmation !== "SUPPRIMER" ||
      (body.reason != null && (typeof body.reason !== "string" || body.reason.length > 500))) {
    return reply({ error: "Confirmation invalide." }, 400);
  }

  const db = createAdminSupabase();
  const id = body.id.toLowerCase();
  const attempt = randomUUID();
  let step = "claim";
  try {
    const claim = unwrap(await db.rpc("claim_consultant_deletion", {
      p_actor: actor, p_target: id, p_email: body.email, p_reason: body.reason?.trim() ?? "", p_attempt: attempt,
      p_sheet_reviewed: body.sheetReviewed === true,
    }));
    if (claim === "deleted") return reply({ ok: true });
    if (claim === "busy") return reply({ error: errors.busy }, 409);
    if (claim !== "claimed") return reply({ error: errors.identity }, claim === "forbidden" ? 403 : 409);

    step = "subscription";
    const target = await readConsultant(db, id);
    if (!target) throw new Error("Target unavailable");
    const subscription = await endSubscription(target.account);
    const job = unwrap(await db.from("consultant_deletions").update({ subscription_status: subscription })
      .eq("account_id", id).eq("attempt", attempt).select("sheet_reviewed_at").single());

    step = "sheets";
    await removeConsultantSectors(db, id, target.account.directory_reference, !!job.sheet_reviewed_at);
    step = "storage";
    await removeConsultantObjects(db, id, attempt);

    step = "finish";
    unwrap(await db.rpc("finish_consultant_deletion", { p_target: id, p_attempt: attempt }));
    return reply({ ok: true });
  } catch {
    if (step !== "claim") {
      const updated = await db.from("consultant_deletions").update({
        result: "failed", failed_step: step, lease_until: null, attempt: null,
        ...(step === "subscription" ? { subscription_status: "failed" } : {}),
      }).eq("account_id", id).eq("attempt", attempt);
      if (updated.error) console.error("Consultant deletion status update failed", attempt, step);
    }
    console.error("Consultant deletion step failed", attempt, step);
    return reply({ error: errors[step] }, 502);
  }
}
