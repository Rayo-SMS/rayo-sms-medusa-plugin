import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsError } from "@rayo-sms/sdk";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { RayoSmsModuleService } from "../modules/rayo-sms/service";
import { configuredSender, rayoSmsClients } from "./clients";

/**
 * Returns the sender of the SMS that the plugin sends: the one that was saved on the settings page,
 * or else the one in `medusa-config.ts`. It is `undefined` only when Rayo SMS is not set up.
 *
 * The provider cannot do this itself, because Medusa gives it no access to the plugin's settings.
 */
export async function defaultSender(container: MedusaContainer): Promise<string | undefined> {
  const saved = await container.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).getSavedSender();
  return saved ?? configuredSender(container);
}

/**
 * Returns the sender ids of the account that an SMS can be sent from, by name, or `null` when Rayo
 * SMS does not answer.
 */
export async function usableSenders(container: MedusaContainer): Promise<string[] | null> {
  // An admin waits for it.
  const [client] = rayoSmsClients(container, { timeoutMs: 5_000, maxRetries: 0 }).values();
  if (!client) return null;
  const labels: string[] = [];
  try {
    for await (const { label } of client.senderIds({ usable: true, limit: 100 })) {
      labels.push(label);
    }
  } catch (error) {
    if (!(error instanceof RayoSmsError)) throw error;
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Rayo SMS: could not get the sender ids. ${error.message}`);
    return null;
  }
  return labels.sort((one, other) => one.localeCompare(other));
}

/** Finds a sender id as Rayo SMS does, whatever the case of its letters is. */
export function findSender(senders: string[], wanted: string): string | undefined {
  const name = wanted.trim().toLowerCase();
  return senders.find((sender) => sender.toLowerCase() === name);
}
