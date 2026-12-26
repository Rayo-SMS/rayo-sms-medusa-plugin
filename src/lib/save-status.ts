import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { RAYO_SMS_MODULE } from "../modules/rayo-sms";
import type { DeliveryUpdate, RayoSmsModuleService } from "../modules/rayo-sms/service";

/** The event a store can subscribe to, emitted each time an SMS's status changes. */
const STATUS_UPDATED = "rayo_sms.status_updated";

/** What the API sends as the error description of an SMS that has no error. */
const NO_ERROR = "no error";

/** Returns the error description, or `null` when the API says that there is no error. */
export function errorDescriptionOf(description: string | null | undefined): string | null {
  return description && description !== NO_ERROR ? description : null;
}

/** Stores an SMS's status and, if it changed, tells the store about it. */
export async function saveStatus(
  container: MedusaContainer,
  { status_updated_at, ...update }: DeliveryUpdate,
): Promise<void> {
  const rayoSms = container.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE);
  const eventBus = container.resolve(Modules.EVENT_BUS);
  const data = { ...update, error_description: errorDescriptionOf(update.error_description) };
  await rayoSms.recordStatus({ ...data, status_updated_at }, () =>
    eventBus.emit({ name: STATUS_UPDATED, data }),
  );
}
