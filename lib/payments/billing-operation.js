import "server-only";
import { randomUUID } from "node:crypto";

export async function beginBillingOperation(db, accountId) {
  const operation = randomUUID();
  const args = { p_account: accountId, p_operation: operation };
  const { data: status, error } = await db.rpc("claim_tesami_billing_operation", args);
  if (error) throw new Error("Verrou de facturation indisponible.");
  return {
    status,
    async release() {
      const result = await db.rpc("release_tesami_billing_operation", args);
      if (result.error) console.warn("Billing operation lock expires automatically", operation);
    },
  };
}
