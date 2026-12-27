import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { settingsResponse } from "../../../../../lib/settings-response";
import { RAYO_SMS_MODULE } from "../../../../../modules/rayo-sms";
import type { RayoSmsModuleService } from "../../../../../modules/rayo-sms/service";
import type { GeneralSettingsBody } from "../../../../body-schemas";

/** Saves the settings that all the order messages share. */
export async function POST(
  req: AuthenticatedMedusaRequest<GeneralSettingsBody>,
  res: MedusaResponse,
): Promise<void> {
  const { language, team_numbers } = req.validatedBody;
  await req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).saveGeneralSettings({
    language,
    teamNumbers: team_numbers.map((number) => number.trim()),
  });
  res.json(await settingsResponse(req.scope));
}

/** Goes back to what `medusa-config.ts` has. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  await req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).saveGeneralSettings(undefined);
  res.json(await settingsResponse(req.scope));
}
