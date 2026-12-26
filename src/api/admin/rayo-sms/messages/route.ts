import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RayoSmsError, type Message } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../../../../lib/clients";
import { errorDescriptionOf } from "../../../../lib/save-status";
import { listSms, type SmsRow } from "../../../../lib/sms-query";
import type { ListSmsQuery } from "../../../query-schemas";

/** The API creates an SMS moments after it accepts the request, so a young one may still come. */
const SMS_CREATED_WITHIN_MS = 10 * 60_000;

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

  const messages = new Map<string, Message>();
  const answered = new Set<string>();
  await Promise.all(
    [...clients].map(async ([providerId, client]) => {
      const ids = rows
        .filter((row) => row.provider_id === providerId && row.request_id)
        .map((row) => row.request_id!);
      if (ids.length === 0) return;
      try {
        const page = await client.listMessages({
          smsServerRequestId: ids,
          limit: ids.length,
          returnMessageContent: true,
        });
        answered.add(providerId);
        for (const message of page.messages) {
          if (message.smsServerRequestId) messages.set(message.smsServerRequestId, message);
        }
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
    messages: rows.map(({ provider_id, request_id, ...row }) => {
      const message = request_id ? messages.get(request_id) : undefined;
      return {
        ...row,
        ...latestStatus(row, message, !!request_id && answered.has(provider_id)),
        order_display_id: row.order_id ? (displayIds.get(row.order_id) ?? null) : null,
        text: message && !message.masked ? (message.message ?? null) : null,
        text_masked: message?.masked ?? false,
      };
    }),
    count,
    limit,
    offset,
    // Whether the page has every text that it can have.
    texts_available: rows.every((row) => !row.request_id || answered.has(row.provider_id)),
  });
}

/** Completes the status of an SMS that Rayo SMS has not reported on yet. */
function latestStatus(
  row: Pick<SmsRow, "status" | "created_at">,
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
  const isOld = Date.now() - row.created_at.getTime() > SMS_CREATED_WITHIN_MS;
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
