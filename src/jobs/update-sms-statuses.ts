import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  isFinalDeliveryStatus,
  MAX_MESSAGES_PAGE_LIMIT,
  type Message,
  RayoSmsError,
  type RayoSmsClient,
} from "@rayo-sms/sdk";
import { rayoSmsClients } from "../lib/clients";
import { saveStatus } from "../lib/save-status";
import { listUnfinishedSms } from "../lib/sms-query";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** A new SMS gets time for its callback first. */
const YOUNGEST_MS = 2 * MINUTE_MS;

/**
 * Rayo SMS gives up waiting for a delivery report after a day. Some SMS never get a status at all,
 * such as a text that went to the same number less than 6 hours ago, so asking has to end.
 */
const OLDEST_MS = 3 * DAY_MS;

/**
 * Asks Rayo SMS about every SMS without a final status, for the callbacks that never arrived and
 * for stores that take none.
 */
export default async function updateSmsStatuses(container: MedusaContainer): Promise<void> {
  for (const [providerId, client] of rayoSmsClients(container)) {
    try {
      await updateStatusesOf(container, providerId, client);
    } catch (error) {
      if (!(error instanceof RayoSmsError)) throw error;
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`Rayo SMS: could not ask for the delivery status of SMS. ${error.message}`);
    }
  }
}

async function updateStatusesOf(
  container: MedusaContainer,
  providerId: string,
  client: RayoSmsClient,
): Promise<void> {
  const now = Date.now();
  const unfinished = await listUnfinishedSms(container, providerId, {
    from: new Date(now - OLDEST_MS),
    to: new Date(now - YOUNGEST_MS),
  });
  const save = async (notificationId: string | undefined, message: Message) => {
    // The others, such as "new", are steps on the way that no callback reports either.
    if (!notificationId || !(message.status === "sent" || isFinalDeliveryStatus(message.status)))
      return;
    await saveStatus(container, {
      message_id: message.id,
      request_id: message.smsServerRequestId,
      notification_id: notificationId,
      status: message.status,
      error_description: message.errorDescription,
      status_updated_at: new Date(message.lastStatusUpdatedAtUtc),
    });
  };

  const notificationIds = new Map(
    unfinished.flatMap(({ id, request_id }) => (request_id ? [[request_id, id]] : [])),
  );
  const requestIds = [...notificationIds.keys()];

  // A notification has one mobile number, so a request has at most one SMS and a page holds all.
  for (let start = 0; start < requestIds.length; start += MAX_MESSAGES_PAGE_LIMIT) {
    const { messages } = await client.listMessages({
      smsServerRequestId: requestIds.slice(start, start + MAX_MESSAGES_PAGE_LIMIT),
      limit: MAX_MESSAGES_PAGE_LIMIT,
    });
    for (const message of messages) {
      await save(notificationIds.get(message.smsServerRequestId ?? ""), message);
    }
  }

  // The API finds the SMS of only one schedule at a time. Once it is found, its request is known.
  for (const { id, request_id, schedule_id } of unfinished) {
    if (request_id || !schedule_id) continue;
    const { messages } = await client.listMessages({ smsRequestScheduleId: schedule_id });
    for (const message of messages) await save(id, message);
  }
}

export const config = { name: "rayo-sms-update-statuses", schedule: "*/15 * * * *" };
