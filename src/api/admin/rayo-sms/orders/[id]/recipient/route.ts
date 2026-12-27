import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { orderRecipient } from "../../../../../../lib/order-details";

/** Returns the mobile number to write to about an order, `null` when there is none. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ to: (await orderRecipient(req.scope, req.params.id!)) ?? null });
}
