import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { settingsResponse } from "../../../../lib/settings-response";

/** Returns the default sender and the settings of the order messages. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  res.json(await settingsResponse(req.scope));
}
