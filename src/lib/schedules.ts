/**
 * What a scheduled SMS has in its notification's `external_id`, before the id of its schedule. An
 * SMS that went out at once has the id of its request there, without a prefix.
 */
export const SCHEDULE_PREFIX = "schedule:";

/** Rayo SMS refuses a time that is closer than this. */
export const SHORTEST_DELAY_MS = 5 * 60_000;

/** Rayo SMS may start a scheduled SMS up to this much later than its time. */
export const LATEST_START_MS = 5 * 60_000;

const DATE_TIME =
  /^(\d{4})-(\d\d)-(\d\d)T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-](0\d|1[0-4]):[0-5]\d)$/;

/**
 * Returns when to send a notification: the `send_at` of its `provider_data`.
 *
 * @returns `undefined` to send it now, and `null` when `send_at` is not a date and time.
 */
export function sendAtOf(
  providerData: Record<string, unknown> | null | undefined,
): Date | null | undefined {
  const value = providerData?.send_at;
  if (value === undefined || value === null) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  // JavaScript moves February 31 to March, but the database would refuse to read it back.
  const [, year, month, day] = (typeof value === "string" && DATE_TIME.exec(value)) || [];
  if (!day || new Date(Date.UTC(+year!, +month! - 1, +day)).getUTCDate() !== +day) return null;
  const sendAt = new Date(value as string);
  return Number.isNaN(sendAt.getTime()) ? null : sendAt;
}
