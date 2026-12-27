import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import type { FilterableNotificationProps, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { rayoSmsChannel } from "../lib/clients";
import { customerNumber, orderDetails, type OrderDetails } from "../lib/order-details";
import { languageOf, orderText } from "../lib/order-text";
import { defaultSender } from "../lib/senders";
import { MissingValueError } from "../lib/templates";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { OrderMessage } from "../modules/rayo-sms/order-messages";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";

const MESSAGE_OF_EVENT: Record<string, OrderMessage> = {
  "order.placed": "placed",
  "shipment.created": "shipped",
  "delivery.created": "delivered",
  "order.canceled": "canceled",
  "payment.refunded": "refunded",
};

interface Sms {
  to: string;
  text: string;
  /** Who gets it, for the idempotency key: a mobile number does not belong there. */
  recipient: string;
}

/** Sends the order messages that are on, to the customer, the store's team, or both. */
export default async function sendOrderMessages({
  event: { name, data },
  container,
}: SubscriberArgs<{ id: string; no_notification?: boolean }>): Promise<void> {
  const message = MESSAGE_OF_EVENT[name];
  const { language, teamNumbers, texts, problems } = await container
    .resolve<RayoSmsModuleService>(RAYO_SMS_MODULE)
    .getOrderMessages();
  if (!message) return;
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  if (problems[message]) {
    logger.error(`Rayo SMS: the message '${message}' was not sent. ${problems[message]}`);
    return;
  }
  const { customer, team } = texts[message] ?? {};
  if (!customer && !team) return;

  const order = await orderDetails(container, message, data.id);
  if (!order) return;

  const skip = (reason: string) =>
    logger.warn(`Rayo SMS: the message '${message}' of ${order.id} was not sent: ${reason}.`);
  const render = (byLanguage: Record<string, string>, code: string) => {
    try {
      return orderText(byLanguage[code]!, code, order);
    } catch (error) {
      if (!(error instanceof MissingValueError)) throw error;
      skip(`the order has no value for {{${error.placeholder}}}`);
      return undefined;
    }
  };

  const messages: Sms[] = [];
  if (customer && !order.noNotification && !data.no_notification) {
    const to = customerNumber(order.addresses);
    const text = render(customer, languageOf(order.locale, customer, language));
    if (!to) skip("its addresses have no valid mobile number");
    else if (text) messages.push({ to, text, recipient: "customer" });
  }
  if (team) {
    const text = render(team, language);
    if (text) {
      messages.push(
        ...teamNumbers.map((to, index) => ({ to, text, recipient: `team-${index + 1}` })),
      );
    }
  }
  if (messages.length === 0) return;
  const from = await defaultSender(container);
  for (const sms of messages) await sendOnce(container, name, message, order, { ...sms, from });
}

/**
 * Sends an SMS unless there was a try before, because an event can arrive twice. Medusa alone would
 * repeat a send that failed, and one that failed on the way back may have been delivered.
 */
async function sendOnce(
  container: MedusaContainer,
  event: string,
  message: OrderMessage,
  order: OrderDetails,
  { to, from, text, recipient }: Sms & { from: string | undefined },
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const notifications = container.resolve(Modules.NOTIFICATION);
  const channel = rayoSmsChannel(container);
  if (!channel) {
    logger.error("Rayo SMS: 'orderMessages' needs the Rayo SMS provider, which is not set up.");
    return;
  }

  const idempotency_key = `rayo-sms:${message}:${order.subjectId}:${recipient}`;
  try {
    const [earlier] = await notifications.listNotifications(
      // Medusa can filter by it, but its type does not say so.
      { idempotency_key } as FilterableNotificationProps,
      { take: 1 },
    );
    if (earlier) return;
    await notifications.createNotifications({
      to,
      from,
      channel,
      template: `order-${message}`,
      content: { text },
      trigger_type: event,
      resource_type: "order",
      resource_id: order.id,
      idempotency_key,
    });
  } catch (error) {
    // It is not thrown again, because the event bus could then run the whole subscriber again.
    const { message: reason } = error as Error;
    // An error of the database can have the whole query in it, with the number.
    const isSafe = !reason.includes(to.replace("+", ""));
    logger.error(
      `Rayo SMS: the message '${message}' of ${order.id} failed. ` +
        (isSafe ? reason : "The store could not save the notification."),
    );
  }
}

export const config: SubscriberConfig = {
  event: Object.keys(MESSAGE_OF_EVENT),
  context: { subscriberId: "rayo-sms-order-messages" },
};
