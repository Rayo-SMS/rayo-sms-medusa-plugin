import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { DELIVERY_STATUSES, FINAL_DELIVERY_STATUSES } from "@rayo-sms/sdk";
import { SCHEDULE_PREFIX } from "./schedules";

/** The statuses of an SMS that has no delivery status yet, which come from its notification. */
const NOTIFICATION_STATUSES = [
  "pending",
  "accepted",
  "send_failed",
  "scheduled",
  "canceled",
] as const;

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
  /** The sender, unless the store's code left it to the provider. */
  from: string | null;
  provider_id: string;
  request_id: string | null;
  /** The schedule of an SMS that was sent for later. */
  schedule_id: string | null;
  send_at: Date | null;
  /** The text of a scheduled SMS, until it goes out. */
  scheduled_text: string | null;
  order_id: string | null;
  status: string;
  error_description: string | null;
  status_updated_at: Date | null;
  created_at: Date;
}

/**
 * The id that Rayo SMS gave the request. Another service may have sent older notifications through
 * a provider with the same id, and the API refuses a whole list when one id in it is not a UUID.
 */
const UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
// A scheduled SMS gets its request when it goes out, so only its delivery has the id.
const REQUEST_ID = `CASE WHEN n.external_id ~* '^${UUID}$' THEN n.external_id
  WHEN d.request_id ~* '^${UUID}$' THEN d.request_id END`;

const IS_SCHEDULED = `n.external_id ~* '^${SCHEDULE_PREFIX}${UUID}$'`;
const SCHEDULE_ID = `CASE WHEN ${IS_SCHEDULED}
  THEN substr(n.external_id, ${SCHEDULE_PREFIX.length + 1}) END`;
const SEND_AT = `CASE WHEN ${IS_SCHEDULED}
  THEN (n.provider_data->>'send_at')::timestamptz END`;

const STATUS = `COALESCE(d.status, CASE
  WHEN n.status = 'failure' THEN 'send_failed'
  WHEN n.status = 'pending' THEN 'pending'
  WHEN s.canceled_at IS NOT NULL THEN 'canceled'
  WHEN ${SEND_AT} > now() THEN 'scheduled'
  ELSE 'accepted' END)`;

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
         SELECT request_id, status, error_description, status_updated_at FROM rayo_sms_delivery
         WHERE notification_id = n.id AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 1
       ) d ON true
       LEFT JOIN rayo_sms_schedule AS s ON s.notification_id = n.id AND s.deleted_at IS NULL`,
    )
    .whereNull("n.deleted_at")
    .whereIn("n.provider_id", providerIds);
}

function smsColumns(container: MedusaContainer) {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  return [
    "n.id",
    "n.to",
    "n.from",
    "n.provider_id",
    knex.raw(`${REQUEST_ID} AS request_id`),
    knex.raw(`${SCHEDULE_ID} AS schedule_id`),
    knex.raw(`${SEND_AT} AS send_at`),
    "s.text AS scheduled_text",
    knex.raw("CASE n.resource_type WHEN 'order' THEN n.resource_id END AS order_id"),
    knex.raw(`${STATUS} AS status`),
    "d.error_description",
    "d.status_updated_at",
    "n.created_at",
  ];
}

/** Returns one of the store's SMS, `undefined` when it has none with this id. */
export async function findSms(
  container: MedusaContainer,
  providerIds: string[],
  id: string,
): Promise<SmsRow | undefined> {
  const rows = await smsQuery(container, providerIds)
    .where("n.id", id)
    .select<SmsRow[]>(smsColumns(container));
  return rows[0];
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
  const rows = await query
    .select<SmsRow[]>(smsColumns(container))
    .orderBy([
      { column: "n.created_at", order: "desc" },
      { column: "n.id", order: "desc" },
    ])
    .limit(limit)
    .offset(offset);
  return { rows, count: Number(count) };
}

/**
 * The SMS of a provider that the API accepted, and that have no final status yet. A scheduled SMS
 * is as old as the time that it goes out at, and has no request until then.
 */
export async function listUnfinishedSms(
  container: MedusaContainer,
  providerId: string,
  { from, to }: { from: Date; to: Date },
): Promise<Pick<SmsRow, "id" | "request_id" | "schedule_id">[]> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  return smsQuery(container, [providerId])
    .whereRaw(`(${REQUEST_ID} IS NOT NULL OR (${IS_SCHEDULED} AND s.canceled_at IS NULL))`)
    .whereRaw(`COALESCE(${SEND_AT}, n.created_at) >= ?`, [from])
    .whereRaw(`COALESCE(${SEND_AT}, n.created_at) < ?`, [to])
    .whereRaw("(d.status IS NULL OR d.status <> ALL(?))", [[...FINAL_DELIVERY_STATUSES]])
    .orderBy("n.created_at")
    .select(
      "n.id",
      knex.raw(`${REQUEST_ID} AS request_id`),
      knex.raw(`${SCHEDULE_ID} AS schedule_id`),
    );
}

/** Keeps the digits of a mobile number, without the `00` that may stand for its plus. */
export function digitsOf(text: string): string {
  return text.replace(/\D/g, "").replace(/^00/, "");
}
