import { model } from "@medusajs/framework/utils";

/**
 * What the store knows about a scheduled SMS and Rayo SMS does not tell: its text, because the API
 * has no text for an SMS that has not been sent yet, and that it was canceled here. The rest is in
 * the notification.
 */
export const RayoSmsSchedule = model.define("rayo_sms_schedule", {
  id: model.id({ prefix: "rsmssch" }).primaryKey(),
  notification_id: model.text().unique(),
  /** Deleted when the SMS goes out. From then on, Rayo SMS has it. */
  text: model.text().nullable(),
  canceled_at: model.dateTime().nullable(),
});
