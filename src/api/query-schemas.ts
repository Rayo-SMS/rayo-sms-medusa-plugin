import { z } from "@medusajs/framework/zod";
import { digitsOf, SMS_STATUSES } from "../lib/sms-query";

const moment = z.string().datetime({ offset: true }).pipe(z.coerce.date()).optional();

/** The query of `GET /admin/rayo-sms/messages`. */
export const listSmsQuery = z.object({
  // The API returns the texts of at most 100 requests at once.
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  q: z
    .string()
    .refine((text) => digitsOf(text) !== "", "Search by the digits of a mobile number.")
    .optional(),
  /** One or more statuses, separated by commas. */
  status: z
    .string()
    .transform((text) => text.split(","))
    .refine((statuses) => statuses.every((status) => SMS_STATUSES.includes(status)), {
      message: `Give one or more of ${SMS_STATUSES.join(", ")}.`,
    })
    .optional(),
  order_id: z.string().min(1).optional(),
  date_from: moment,
  date_to: moment,
});

export type ListSmsQuery = z.infer<typeof listSmsQuery>;
