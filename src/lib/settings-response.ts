import type { MedusaContainer } from "@medusajs/framework/types";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import {
  describe,
  messageProblem,
  ORDER_MESSAGES,
  PLACEHOLDERS,
} from "../modules/rayo-sms/order-messages";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";
import { configuredSender, rayoSmsSimulates } from "./clients";

/** Returns the settings as the settings page reads them. */
export async function settingsResponse(container: MedusaContainer) {
  const rayoSms = container.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE);
  const [{ settings, saved, configured }, savedSender] = await Promise.all([
    rayoSms.getOrderSettings(),
    rayoSms.getSavedSender(),
  ]);
  const senderOfConfig = configuredSender(container) ?? null;
  const origin = (key: string) => ({
    /** Whether it was saved on the page, and so replaces what `medusa-config.ts` has. */
    is_saved: saved.includes(key),
    is_configured: configured.includes(key),
  });

  return {
    simulate: rayoSmsSimulates(container),
    sender: {
      sender: savedSender ?? senderOfConfig,
      /** What the store's own code sends from, and what a reset goes back to. */
      configured_sender: senderOfConfig,
      is_saved: savedSender !== undefined,
      is_configured: senderOfConfig !== null,
    },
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
