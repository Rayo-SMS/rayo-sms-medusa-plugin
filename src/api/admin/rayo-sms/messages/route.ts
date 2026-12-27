import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { type ListMessagesQuery, type Message, RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../../../../lib/clients";
import { errorDescriptionOf } from "../../../../lib/save-status";
import { listSms, type SmsRow } from "../../../../lib/sms-query";
import { LATEST_START_MS } from "../../../../lib/schedules";
import { sendFromAdmin } from "../../../../lib/send-from-admin";
import type { SendSmsBody } from "../../../body-schemas";
import type { ListSmsQuery } from "../../../query-schemas";

/** The API creates an SMS moments after it accepts the request, so a young one may still come. */
const SMS_CREATED_WITHIN_MS = 10 * 60_000;

/** The API finds the SMS of one schedule at a time. The job asks about any others. */
const MAX_SCHEDULES_TO_ASK_ABOUT = 10;

/** Lists the SMS that this store sent, with their texts when Rayo SMS answers. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, ListSmsQuery>,
  res: MedusaResponse,
): Promise<void> {
  const { limit, offset, q, status, order_id, date_from, date_to } =
    req.validatedQuery as ListSmsQuery;
  // An admin waits for this page, and it works without the API too.
  const clients = rayoSmsClients(req.scope, { timeoutMs: 5_000, maxRetries: 0 });

  const { rows, count } = await listSms(
    req.scope,
    {
      providerIds: [...clients.keys()],
      q,
      status,
      orderId: order_id,
      from: date_from,
      to: date_to,
    },
    { limit, offset },
  );

  /** The messages by the notification's id, and the notifications that the API answered about. */
  const messages = new Map<string, Message>();
  const answered = new Set<string>();
  await Promise.all(
    [...clients].map(async ([providerId, client]) => {
      const ofProvider = rows.filter((row) => row.provider_id === providerId);
      const requested = ofProvider.filter((row) => row.request_id);
      // Its time has passed, but no status has come yet.
      const due = ofProvider
        .filter((row) => !row.request_id && row.schedule_id && row.status === "accepted")
        .slice(0, MAX_SCHEDULES_TO_ASK_ABOUT);
      const ask = async (asked: SmsRow[], query: ListMessagesQuery) => {
        const page = await client.listMessages({ ...query, returnMessageContent: true });
        for (const row of asked) {
          answered.add(row.id);
          const message = page.messages.find(
            ({ smsServerRequestId }) => !row.request_id || smsServerRequestId === row.request_id,
          );
          if (message) messages.set(row.id, message);
        }
      };
      try {
        await Promise.all([
          requested.length > 0 &&
            ask(requested, {
              smsServerRequestId: requested.map((row) => row.request_id!),
              limit: requested.length,
            }),
          ...due.map((row) => ask([row], { smsRequestScheduleId: row.schedule_id! })),
        ]);
      } catch (error) {
        if (!(error instanceof RayoSmsError)) throw error;
        req.scope
          .resolve(ContainerRegistrationKeys.LOGGER)
          .warn(`Rayo SMS: could not get the texts of the SMS list. ${error.message}`);
      }
    }),
  );

  const displayIds = await orderDisplayIds(req, rows);
  res.json({
    messages: rows.map((row) => {
      const message = messages.get(row.id);
      return {
        id: row.id,
        to: row.to,
        from: row.from ?? message?.senderId ?? null,
        order_id: row.order_id,
        order_display_id: row.order_id ? (displayIds.get(row.order_id) ?? null) : null,
        status: row.status,
        error_description: row.error_description,
        status_updated_at: row.status_updated_at,
        created_at: row.created_at,
        send_at: row.send_at,
        ...latestStatus(row, message, answered.has(row.id)),
        text: message ? (message.masked ? null : (message.message ?? null)) : row.scheduled_text,
        text_masked: message?.masked ?? false,
      };
    }),
    count,
    limit,
    offset,
    // Whether the page has every text that it can have.
    texts_available: rows.every((row) => !row.request_id || answered.has(row.id)),
  });
}

/** Sends an SMS that an admin wrote, now or later. */
export async function POST(
  req: AuthenticatedMedusaRequest<SendSmsBody>,
  res: MedusaResponse,
): Promise<void> {
  res.json(await sendFromAdmin(req.scope, req.validatedBody));
}

/** Completes the status of an SMS that Rayo SMS has not reported on yet. */
function latestStatus(
  row: Pick<SmsRow, "status" | "created_at" | "send_at">,
  message: Message | undefined,
  apiAnswered: boolean,
): Partial<SmsRow> {
  if (row.status !== "accepted" || !apiAnswered) return {};
  if (message) {
    return {
      status: message.status,
      error_description: errorDescriptionOf(message.errorDescription),
      status_updated_at: new Date(message.lastStatusUpdatedAtUtc),
    };
  }
  const startedAt = row.send_at
    ? row.send_at.getTime() + LATEST_START_MS
    : row.created_at.getTime();
  const isOld = Date.now() - startedAt > SMS_CREATED_WITHIN_MS;
  return isOld ? { status: "no_sms" } : {};
}

async function orderDisplayIds(
  req: AuthenticatedMedusaRequest<unknown, ListSmsQuery>,
  rows: SmsRow[],
): Promise<Map<string, number>> {
  const ids = [...new Set(rows.flatMap((row) => row.order_id ?? []))];
  if (ids.length === 0) return new Map();
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "display_id"],
    filters: { id: ids },
  });
  return new Map(data.map((order) => [order.id, Number(order.display_id)]));
}
