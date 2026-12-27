import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { findSender, usableSenders } from "../../../../../lib/senders";
import { settingsResponse } from "../../../../../lib/settings-response";
import { RAYO_SMS_MODULE } from "../../../../../modules/rayo-sms";
import type { RayoSmsModuleService } from "../../../../../modules/rayo-sms/service";
import type { SenderSettingsBody } from "../../../../body-schemas";

/** Saves the default sender. A wrong one would stop the order messages, so it is checked first. */
export async function POST(
  req: AuthenticatedMedusaRequest<SenderSettingsBody>,
  res: MedusaResponse,
): Promise<void> {
  const { sender: wanted } = req.validatedBody;
  const senders = await usableSenders(req.scope);
  if (!senders) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Rayo SMS does not answer now, so the sender could not be checked. Try again later.",
    );
  }
  const sender = findSender(senders, wanted);
  if (!sender) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      // It can be a mobile number, and Medusa may write the error to the log.
      "This is not an active and confirmed sender id of your Rayo SMS account.",
    );
  }
  await req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).saveSender(sender);
  res.json(await settingsResponse(req.scope));
}

/** Goes back to the sender that `medusa-config.ts` has. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  await req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).saveSender(undefined);
  res.json(await settingsResponse(req.scope));
}
