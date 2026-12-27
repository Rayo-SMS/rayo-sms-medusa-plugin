import type { CreateNotificationDTO, MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { rayoSmsChannel } from "./clients";
import { defaultSender } from "./senders";

/**
 * Sends an SMS for an admin who waits for it, and returns the id of its notification. Without a
 * `from`, it goes out from the default sender.
 *
 * @throws {MedusaError} If it was not sent, in words for the admin.
 */
export async function createSms(
  container: MedusaContainer,
  { to, ...notification }: Omit<CreateNotificationDTO, "channel">,
): Promise<string> {
  const channel = rayoSmsChannel(container);
  if (!channel) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The Rayo SMS provider is not set up.");
  }
  const from = notification.from ?? (await defaultSender(container));
  try {
    const { id } = await container
      .resolve(Modules.NOTIFICATION)
      .createNotifications({ ...notification, from, to: to.trim(), channel });
    return id;
  } catch (error) {
    // Medusa puts a line with the notification's id before the provider's own words.
    const reason = (error as Error).message.split("\n").slice(1).join(" ").trim();
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      reason || "The store could not send the SMS. Its log has the reason.",
    );
  }
}
