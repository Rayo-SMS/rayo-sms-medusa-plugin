import { z } from "@medusajs/framework/zod";
import {
  isFullNumber,
  ORDER_MESSAGES,
  type OrderMessage,
  RECIPIENTS,
} from "../modules/rayo-sms/order-messages";

/** The API takes no longer SMS. */
const text = z.string().max(1000);
const smsText = z.string().trim().min(1, "Write a text.").max(1000);
const language = z.string().max(3);
const number = z.string().max(40).refine(isFullNumber, {
  message: "Write each mobile number with + and the country code, such as +306900000001.",
});

/** The body of `POST /admin/rayo-sms/settings/general`. */
export const generalSettingsBody = z
  .object({ language, team_numbers: z.array(number).max(20) })
  .strict();
export type GeneralSettingsBody = z.infer<typeof generalSettingsBody>;

/** The name of a sender id. Rayo SMS has none that is longer. */
const sender = z.string().trim().min(1, "Choose a sender.").max(50);

/** The body of `POST /admin/rayo-sms/settings/sender`. */
export const senderSettingsBody = z.object({ sender }).strict();
export type SenderSettingsBody = z.infer<typeof senderSettingsBody>;

/** The body of `POST /admin/rayo-sms/settings/messages/:message`. */
export const messageSettingsBody = z
  .object({
    enabled: z.boolean(),
    to: z.enum(RECIPIENTS),
    /** The customer's texts, by language. */
    text: z.record(language, text).refine((texts) => Object.keys(texts).length <= 20, {
      message: "A message can have texts in at most 20 languages.",
    }),
    team_text: text,
  })
  .strict();
export type MessageSettingsBody = z.infer<typeof messageSettingsBody>;

const exampleText = z.object({
  message: z.enum(ORDER_MESSAGES as unknown as [OrderMessage, ...OrderMessage[]]),
  language,
  text,
});

/** The body of `POST /admin/rayo-sms/preview`. */
export const previewBody = exampleText.extend({ to: number.optional() }).strict();
export type PreviewBody = z.infer<typeof previewBody>;

/** The body of `POST /admin/rayo-sms/test-sms`. */
export const testSmsBody = exampleText.extend({ to: number }).strict();
export type TestSmsBody = z.infer<typeof testSmsBody>;

/** The body of `POST /admin/rayo-sms/cost`. */
export const costBody = z.object({ text: smsText, to: number.optional() }).strict();
export type CostBody = z.infer<typeof costBody>;

/** The body of `POST /admin/rayo-sms/messages`. */
export const sendSmsBody = z
  .object({
    to: number,
    /** The sender id. Without it, the default one. */
    from: sender.optional(),
    text: smsText,
    /** When to send it. Without it, now. */
    send_at: z.string().datetime({ offset: true }).pipe(z.coerce.date()).optional(),
    /** The order or the customer that it is about. */
    order_id: z.string().min(1).optional(),
    customer_id: z.string().min(1).optional(),
  })
  .strict();
export type SendSmsBody = z.infer<typeof sendSmsBody>;
