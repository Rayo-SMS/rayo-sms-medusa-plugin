import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { defaultSender, findSender, usableSenders } from "../../../../lib/senders";

/** Returns the default sender, and the ones that an SMS can be sent from. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  const [sender, senders] = await Promise.all([defaultSender(req.scope), usableSenders(req.scope)]);
  res.json({
    default_sender: sender ?? null,
    // Both are null when Rayo SMS does not answer.
    is_default_usable: senders && !!sender && findSender(senders, sender) !== undefined,
    senders,
  });
}
