import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { RayoSmsClient, type RayoSmsClientOptions } from "@rayo-sms/sdk";
import type { RayoSmsOptions } from "../providers/rayo-sms/service";

const PROVIDER = "@rayo-sms/medusa-plugin/providers/rayo-sms";

interface NotificationModuleConfig {
  options?: {
    providers?: {
      resolve?: unknown;
      id?: string;
      options?: RayoSmsOptions & { channels?: string[] };
    }[];
  };
}

/** The Rayo SMS providers in `medusa-config.ts`: their ids and options. */
function rayoSmsProviders(container: MedusaContainer) {
  const { modules } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE);
  const config = modules?.[Modules.NOTIFICATION] as NotificationModuleConfig | undefined;
  return (config?.options?.providers ?? []).flatMap(({ resolve, id, options }) =>
    resolve === PROVIDER && id && options ? [{ id, options }] : [],
  );
}

/** Returns the notification channel that Rayo SMS sends for, `undefined` when it is not set up. */
export function rayoSmsChannel(container: MedusaContainer): string | undefined {
  return rayoSmsProviders(container)[0]?.options.channels?.[0];
}

/** Returns the sender that `medusa-config.ts` has, `undefined` when Rayo SMS is not set up. */
export function configuredSender(container: MedusaContainer): string | undefined {
  return rayoSmsProviders(container)[0]?.options.sender.trim();
}

/** Whether the store only simulates its SMS. */
export function rayoSmsSimulates(container: MedusaContainer): boolean {
  return rayoSmsProviders(container)[0]?.options.simulate ?? false;
}

/**
 * Returns an API client for each Rayo SMS provider in `medusa-config.ts`, by the provider's id,
 * which Medusa stores with every notification. This way merchants give their API key only once.
 */
export function rayoSmsClients(
  container: MedusaContainer,
  settings?: Pick<RayoSmsClientOptions, "timeoutMs" | "maxRetries">,
): Map<string, RayoSmsClient> {
  return new Map(
    rayoSmsProviders(container).map(({ id, options: { apiKey, baseUrl } }) => [
      id,
      new RayoSmsClient({ apiKey, baseUrl, ...settings }),
    ]),
  );
}
