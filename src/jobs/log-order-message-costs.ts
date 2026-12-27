import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../lib/clients";
import { EXAMPLE_ORDER } from "../lib/example-order";
import { orderText } from "../lib/order-text";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";

/**
 * Writes to the log how long each order message is and what it costs, and which settings of
 * `medusa-config.ts` are not used. Nothing is sent.
 */
export default async function logOrderMessageCosts(container: MedusaContainer): Promise<void> {
  const settings = container.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE);
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const { saved, configured } = await settings.getOrderSettings();
  const replaced = configured.filter((key) => saved.includes(key));
  if (replaced.length > 0) {
    logger.warn(
      `Rayo SMS: 'orderMessages' in medusa-config.ts is not used for ${replaced.join(", ")}, ` +
        "because it was saved on the settings page in the admin.",
    );
  }

  const { texts, problems } = await settings.getOrderMessages();
  for (const [message, problem] of Object.entries(problems)) {
    logger.error(`Rayo SMS: the message '${message}' is on but cannot be sent. ${problem}`);
  }

  const [client] = rayoSmsClients(container).values();
  if (!client) return;
  for (const [message, byAudience] of Object.entries(texts)) {
    for (const [audience, byLanguage] of Object.entries(byAudience)) {
      for (const [language, text] of Object.entries(byLanguage)) {
        const name = `'${message}' to the ${audience} in '${language}'`;
        try {
          const { characters, parts, credits } = await client.previewSms({
            smsBody: orderText(text, language, EXAMPLE_ORDER),
          });
          logger.info(
            `Rayo SMS: ${name} has about ${characters} characters, ${parts} SMS part(s), and costs ` +
              `about ${credits} credit(s) in your account's country.`,
          );
        } catch (error) {
          if (!(error instanceof RayoSmsError)) throw error;
          logger.warn(`Rayo SMS: could not estimate the cost of ${name}. ${error.message}`);
        }
      }
    }
  }
}

/** Once, in the first minute after the store starts. */
export const config = {
  name: "rayo-sms-log-order-message-costs",
  schedule: "* * * * *",
  numberOfExecutions: 1,
};
