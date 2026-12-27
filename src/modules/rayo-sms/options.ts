import { MedusaError } from "@medusajs/framework/utils";
import type { OrderMessagesOptions } from "./order-messages";

/** The plugin's options, in the `plugins` list of `medusa-config.ts`. */
export interface RayoSmsPluginOptions {
  /**
   * The signing secret of the callback that points to your store. Without it, the plugin takes no
   * callbacks. While you move to another callback, give the secrets of both.
   */
  callbackSigningSecret?: string | string[];
  /** The admin warns when your account has fewer credits than this. Defaults to 100. */
  lowCreditThreshold?: number;
  /**
   * Lets admin users write and send SMS, which use your credits. Off by default, because every
   * admin user can then send, unless your store has Medusa's roles.
   */
  sendFromAdmin?: boolean;
  /** The SMS to send when something happens to an order. All of them are off by default. */
  orderMessages?: OrderMessagesOptions;
}

/** Returns the number of credits below which the admin warns. */
export function lowCreditThresholdOf(options: RayoSmsPluginOptions | undefined): number {
  const value: unknown = options?.lowCreditThreshold ?? 100;
  if (typeof value !== "number" || !(value >= 0)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Rayo SMS: the 'lowCreditThreshold' option must be a number from 0, not text.",
    );
  }
  return value;
}

/** Returns whether admin users may write and send SMS. */
export function sendFromAdminOf(options: RayoSmsPluginOptions | undefined): boolean {
  const value: unknown = options?.sendFromAdmin ?? false;
  if (typeof value !== "boolean") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Rayo SMS: the 'sendFromAdmin' option must be true or false, not text.",
    );
  }
  return value;
}

/** Returns the signing secrets, none when the option is not set. */
export function signingSecretsOf(options: RayoSmsPluginOptions | undefined): string[] {
  const value: unknown = options?.callbackSigningSecret;
  if (value === undefined) return [];
  const secrets: unknown[] = Array.isArray(value) ? value : [value];
  if (
    secrets.length === 0 ||
    !secrets.every((secret) => typeof secret === "string" && secret.trim() !== "")
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Rayo SMS: the 'callbackSigningSecret' option must be a text that is not empty, or a list of them.",
    );
  }
  return (secrets as string[]).map((secret) => secret.trim());
}
