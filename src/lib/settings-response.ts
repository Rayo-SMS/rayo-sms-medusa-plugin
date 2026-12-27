import type { MedusaContainer } from "@medusajs/framework/types";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import {
  describe,
  messageProblem,
  ORDER_MESSAGES,
  PLACEHOLDERS,
} from "../modules/rayo-sms/order-messages";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";
import { rayoSmsSimulates } from "./clients";

/** Returns the settings of the order messages as the settings page reads them. */
export async function settingsResponse(container: MedusaContainer) {
  const { settings, saved, configured } = await container
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .getOrderSettings();
  const origin = (key: string) => ({
    /** Whether it was saved on the page, and so replaces what `medusa-config.ts` has. */
    is_saved: saved.includes(key),
    is_configured: configured.includes(key),
  });

  return {
    simulate: rayoSmsSimulates(container),
    general: {
      language: settings.general.language,
      team_numbers: settings.general.teamNumbers,
      ...origin("general"),
    },
    messages: ORDER_MESSAGES.map((message) => {
      const { enabled, to, text, teamText } = settings.messages[message];
      const problem =
        enabled && messageProblem(message, settings.messages[message], settings.general);
      return {
        message,
        enabled,
        to,
        text,
        team_text: teamText,
        placeholders: PLACEHOLDERS[message],
        problem: problem ? describe(problem) : null,
        ...origin(message),
      };
    }),
  };
}
