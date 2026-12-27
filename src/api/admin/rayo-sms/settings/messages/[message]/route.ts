import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { settingsResponse } from "../../../../../../lib/settings-response";
import { RAYO_SMS_MODULE } from "../../../../../../modules/rayo-sms";
import {
  isOrderMessage,
  type OrderMessage,
} from "../../../../../../modules/rayo-sms/order-messages";
import type { RayoSmsModuleService } from "../../../../../../modules/rayo-sms/service";
import type { MessageSettingsBody } from "../../../../../body-schemas";

/** Saves the settings of an order message. */
export async function POST(
  req: AuthenticatedMedusaRequest<MessageSettingsBody>,
  res: MedusaResponse,
): Promise<void> {
  const { enabled, to, text, team_text } = req.validatedBody;
  await req.scope
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .saveOrderMessage(messageOf(req), { enabled, to, text, teamText: team_text });
  res.json(await settingsResponse(req.scope));
}

/** Goes back to what `medusa-config.ts` has. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  await req.scope
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .saveOrderMessage(messageOf(req), undefined);
  res.json(await settingsResponse(req.scope));
}

function messageOf(req: AuthenticatedMedusaRequest): OrderMessage {
  const { message } = req.params;
  if (message && isOrderMessage(message)) return message;
  throw new MedusaError(MedusaError.Types.NOT_FOUND, "There is no such order message.");
}
