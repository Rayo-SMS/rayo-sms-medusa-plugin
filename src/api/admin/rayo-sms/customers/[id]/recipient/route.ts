import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { customerRecipient } from "../../../../../../lib/order-details";

/** Returns the mobile number to write to about a customer, `null` when there is none. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ to: (await customerRecipient(req.scope, req.params.id!)) ?? null });
}
