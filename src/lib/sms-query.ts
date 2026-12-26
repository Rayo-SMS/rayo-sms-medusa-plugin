import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { DELIVERY_STATUSES, FINAL_DELIVERY_STATUSES } from "@rayo-sms/sdk";

/** The statuses of an SMS that has no delivery status yet, which come from its notification. */
const NOTIFICATION_STATUSES = ["pending", "accepted", "send_failed"] as const;

/** Every status that the SMS list can show and filter by. */
export const SMS_STATUSES: readonly string[] = [...DELIVERY_STATUSES, ...NOTIFICATION_STATUSES];

export interface SmsFilters {
  /** The ids of the store's Rayo SMS providers. */
  providerIds: string[];
  /** Part of a mobile number. */
  q?: string;
  status?: string[];
  orderId?: string;
  from?: Date;
  to?: Date;
}

export interface SmsRow {
  id: string;
  to: string;
  provider_id: string;
  request_id: string | null;
  order_id: string | null;
  status: string;
  error_description: string | null;
  status_updated_at: Date | null;
  created_at: Date;
}

const STATUS = `COALESCE(d.status, CASE n.status
  WHEN 'failure' THEN 'send_failed' WHEN 'pending' THEN 'pending' ELSE 'accepted' END)`;

/**
 * The id that Rayo SMS gave the request. Another service may have sent older notifications through
 * a provider with the same id, and the API refuses a whole list when one id in it is not a UUID.
 */
const REQUEST_ID = `CASE WHEN n.external_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  THEN n.external_id END`;

/**
 * The store's SMS with their latest delivery status. Notifications belong to another module, and
 * Medusa cannot filter or sort one module's records by those of another, so this reads both tables
 * itself. It never writes.
 */
function smsQuery(container: MedusaContainer, providerIds: string[]) {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  return knex("notification as n")
    .joinRaw(
      `LEFT JOIN LATERAL (
         SELECT status, error_description, status_updated_at FROM rayo_sms_delivery
         WHERE notification_id = n.id AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 1
       ) d ON true`,
    )
    .whereNull("n.deleted_at")
    .whereIn("n.provider_id", providerIds);
}

/** Returns one page of the store's SMS, the newest first, and how many there are in all. */
export async function listSms(
  container: MedusaContainer,
  { providerIds, q, status, orderId, from, to }: SmsFilters,
  { limit, offset }: { limit: number; offset: number },
): Promise<{ rows: SmsRow[]; count: number }> {
  const query = smsQuery(container, providerIds);
  if (q !== undefined) {
    // Numbers are stored as they were typed, with spaces, dashes or a plus.
    query.whereRaw(`regexp_replace(n."to", '\\D', '', 'g') LIKE ?`, [`%${digitsOf(q)}%`]);
  }
  if (status) query.whereRaw(`${STATUS} = ANY(?)`, [status]);
  if (orderId) query.where({ "n.resource_type": "order", "n.resource_id": orderId });
  if (from) query.where("n.created_at", ">=", from);
  if (to) query.where("n.created_at", "<", to);

  const [{ count }] = await query.clone().count<{ count: string }[]>("* as count");
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const rows = await query
    .select<SmsRow[]>(
      "n.id",
      "n.to",
      "n.provider_id",
      knex.raw(`${REQUEST_ID} AS request_id`),
      knex.raw("CASE n.resource_type WHEN 'order' THEN n.resource_id END AS order_id"),
      knex.raw(`${STATUS} AS status`),
      "d.error_description",
      "d.status_updated_at",
      "n.created_at",
    )
    .orderBy([
      { column: "n.created_at", order: "desc" },
      { column: "n.id", order: "desc" },
    ])
    .limit(limit)
    .offset(offset);
  return { rows, count: Number(count) };
}

/** The SMS of a provider that the API accepted, and that have no final status yet. */
export async function listUnfinishedSms(
  container: MedusaContainer,
  providerId: string,
  { from, to }: { from: Date; to: Date },
): Promise<{ id: string; request_id: string }[]> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  return smsQuery(container, [providerId])
    .whereRaw(`${REQUEST_ID} IS NOT NULL`)
    .where("n.created_at", ">=", from)
    .where("n.created_at", "<", to)
    .whereRaw("(d.status IS NULL OR d.status <> ALL(?))", [[...FINAL_DELIVERY_STATUSES]])
    .orderBy("n.created_at")
    .select("n.id", knex.raw(`${REQUEST_ID} AS request_id`));
}

/** Keeps the digits of a mobile number, without the `00` that may stand for its plus. */
export function digitsOf(text: string): string {
  return text.replace(/\D/g, "").replace(/^00/, "");
}
