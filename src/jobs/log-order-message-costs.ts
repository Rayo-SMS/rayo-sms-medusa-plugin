import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../lib/clients";
import type { OrderDetails } from "../lib/order-details";
import { orderText } from "../lib/order-text";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";

/** Values of an ordinary length, because the texts are measured before there is an order. */
const EXAMPLE: OrderDetails = {
  id: "example",
  subjectId: "example",
  displayId: "1234",
  locale: null,
  noNotification: false,
  currencyCode: "eur",
  total: 123.45,
  addresses: [{ first_name: "Alexandra" }],
  tracking: { number: "1234567890", url: "https://example.com/track/1234567890" },
  refundAmount: 123.45,
};

/** Writes to the log how long each order message is and what it costs. Nothing is sent. */
export default async function logOrderMessageCosts(container: MedusaContainer): Promise<void> {
  const { texts } = await container
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .getOrderMessages();
  const [client] = rayoSmsClients(container).values();
  if (!client) return;

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  for (const [message, byAudience] of Object.entries(texts)) {
    for (const [audience, byLanguage] of Object.entries(byAudience)) {
      for (const [language, text] of Object.entries(byLanguage)) {
        const name = `'${message}' to the ${audience} in '${language}'`;
        try {
          const { characters, parts, credits } = await client.previewSms({
            smsBody: orderText(text, language, EXAMPLE),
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
