import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsApiError, RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "./clients";

export interface Cost {
  cost: { characters: number; parts: number; credits: number; encoding: string } | null;
  /** Why the cost is not known, in words for the admin. */
  cost_problem: string | null;
}

/** Returns how long an SMS is and what it costs. Nothing is sent or saved. */
export async function costOf(container: MedusaContainer, text: string, to?: string): Promise<Cost> {
  // An admin waits for it, and can go on without it.
  const [client] = rayoSmsClients(container, { timeoutMs: 5_000, maxRetries: 0 }).values();
  if (!client) return { cost: null, cost_problem: "The Rayo SMS provider is not set up." };
  try {
    const { characters, parts, credits, encoding } = await client.previewSms({
      smsBody: text,
      ...(to && { toMobileNumber: to }),
    });
    return { cost: { characters, parts, credits, encoding }, cost_problem: null };
  } catch (error) {
    if (!(error instanceof RayoSmsError)) throw error;
    const isAnswer = error instanceof RayoSmsApiError && error.status < 500;
    // The message can have the number in it.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Rayo SMS: could not get the cost of a text. ${isAnswer ? error.status : error.name}`);
    return {
      cost: null,
      cost_problem: isAnswer
        ? `Rayo SMS answered: ${error.error ?? error.status}`
        : "Rayo SMS did not answer.",
    };
  }
}
