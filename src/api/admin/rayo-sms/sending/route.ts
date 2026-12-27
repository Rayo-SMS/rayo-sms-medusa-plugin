import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { rayoSmsSimulates } from "../../../../lib/clients";
import { RAYO_SMS_MODULE } from "../../../../modules/rayo-sms";
import type { RayoSmsModuleService } from "../../../../modules/rayo-sms/service";

/** Tells the admin whether to show what sends SMS. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  const rayoSms = req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE);
  res.json({ enabled: await rayoSms.canSendFromAdmin(), simulate: rayoSmsSimulates(req.scope) });
}
