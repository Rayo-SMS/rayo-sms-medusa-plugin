import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { RayoSmsError } from "@rayo-sms/sdk";
import type { SendSmsBody } from "../api/body-schemas";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";
import { rayoSmsClients, rayoSmsSimulates } from "./clients";
import { createSms } from "./create-sms";
import { SHORTEST_DELAY_MS } from "./schedules";
import { digitsOf } from "./sms-query";

/** Rayo SMS does not send the same text to the same number again within this time. */
const REPEAT_MS = 6 * 60 * 60_000;

/**
 * Sends an SMS that an admin wrote, now or later.
 *
 * @throws {MedusaError} If it was not sent, in words for the admin.
 */
export async function sendFromAdmin(
  container: MedusaContainer,
  { to, from, text, send_at: sendAt, order_id: orderId, customer_id: customerId }: SendSmsBody,
): Promise<{ id: string; simulated: boolean }> {
  const rayoSms = container.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE);
  if (!(await rayoSms.canSendFromAdmin())) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Sending from the admin is off. Turn it on with 'sendFromAdmin' in medusa-config.ts.",
    );
  }
  if (sendAt && sendAt.getTime() - Date.now() <= SHORTEST_DELAY_MS) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Choose a time that is more than 5 minutes from now.",
    );
  }
  // It holds only for an SMS that goes out at once.
  if (!sendAt && (await wasJustSent(container, to, text))) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The same text went to this number less than 6 hours ago, and Rayo SMS does not send it " +
        "again so soon. Change the text, or schedule the SMS.",
    );
  }

  const id = await createSms(container, {
    to,
    from,
    template: "admin-message",
    content: { text },
    ...(orderId && { resource_type: "order", resource_id: orderId }),
    ...(customerId && { receiver_id: customerId }),
    ...(sendAt && { provider_data: { send_at: sendAt.toISOString() } }),
  });
  if (sendAt) await keepText(container, rayoSms, id, text);
  return { id, simulated: rayoSmsSimulates(container) };
}

/** The API would accept the same text and send nothing, so an admin has to know before. */
async function wasJustSent(container: MedusaContainer, to: string, text: string): Promise<boolean> {
  const [client] = rayoSmsClients(container, { timeoutMs: 5_000, maxRetries: 0 }).values();
  if (!client) return false;
  try {
    const { messages } = await client.listMessages({
      mobileNumber: digitsOf(to),
      dateFrom: new Date(Date.now() - REPEAT_MS),
      status: ["new", "sent", "delivered", "not_delivered", "unknown_delivery"],
      sort: "desc",
      limit: 100,
      returnMessageContent: true,
    });
    return messages.some(({ message, masked }) => !masked && message === text);
  } catch (error) {
    if (!(error instanceof RayoSmsError)) throw error;
    // The error can have the number in it.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Rayo SMS: could not check whether a text was sent before. ${error.name}`);
    return false;
  }
}

/** The SMS is scheduled by now, so an error here must not look like a failed send. */
async function keepText(
  container: MedusaContainer,
  rayoSms: RayoSmsModuleService,
  notificationId: string,
  text: string,
): Promise<void> {
  try {
    await rayoSms.createRayoSmsSchedules({ notification_id: notificationId, text });
  } catch (error) {
    // The database's own message can have the text in it.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Rayo SMS: ${notificationId} is scheduled, but its text could not be stored for the ` +
          `admin. ${(error as Error).name}`,
      );
  }
}
