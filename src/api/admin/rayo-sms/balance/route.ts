import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../../../../lib/clients";
import { RAYO_SMS_MODULE } from "../../../../modules/rayo-sms";
import type { RayoSmsModuleService } from "../../../../modules/rayo-sms/service";

/** Returns the credits left, `null` when they are not known. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  const threshold = await req.scope
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .getLowCreditThreshold();
  // Medusa gives each channel to one provider, so a store has one account for its SMS.
  const [client] = rayoSmsClients(req.scope, { timeoutMs: 5_000, maxRetries: 0 }).values();

  let credits: number | null = null;
  try {
    if (client) credits = (await client.getBalance()).balance.credits;
  } catch (error) {
    if (!(error instanceof RayoSmsError)) throw error;
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Rayo SMS: could not get the balance. ${error.message}`);
  }
  res.json({ credits, is_low: credits !== null && credits < threshold });
}
