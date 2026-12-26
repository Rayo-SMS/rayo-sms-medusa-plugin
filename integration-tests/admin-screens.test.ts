import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptedAs, startFakeApi } from "../test/fake-api";
import { installPlugin } from "./install-plugin";

/** The built job, as Medusa runs it. */
const { default: updateSmsStatuses } = createRequire(__filename)(
  "../.medusa/server/src/jobs/update-sms-statuses",
) as typeof import("../src/jobs/update-sms-statuses");

let api: Awaited<ReturnType<typeof startFakeApi>>;
beforeAll(async () => {
  installPlugin();
  api = await startFakeApi();
  process.env.RAYO_SMS_BASE_URL = api.baseUrl;
  process.env.RAYO_SMS_CALLBACK_SIGNING_SECRET = "test-signing-secret";
});
afterAll(() => api.close());

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Runs a small Medusa store with the built plugin. */
medusaIntegrationTestRunner({
  cwd: join(__dirname, "store"),
  testSuite: ({ getContainer }) => {
    beforeEach(() => api.reset());

    /** Creates an SMS notification that was sent some time ago, and returns its ids. */
    async function sendSms({
      ago = HOUR_MS,
      requestId = randomUUID(),
      ...fields
    }: { ago?: number; requestId?: string; [field: string]: unknown } = {}) {
      api.answerWith(acceptedAs(requestId));
      const notification = await getContainer()
        .resolve(Modules.NOTIFICATION)
        .createNotifications({
          to: "+30 690 000 0001",
          channel: "sms",
          template: "test",
          content: { text: "Hello" },
          ...fields,
        });
      await getContainer()
        .resolve(ContainerRegistrationKeys.PG_CONNECTION)("notification")
        .where({ id: notification.id })
        .update({ created_at: new Date(Date.now() - ago) });
      return { id: notification.id, requestId };
    }

    function message(requestId: string, overrides: Record<string, unknown> = {}) {
      return {
        id: `message-of-${requestId}`,
        smsServerRequestId: requestId,
        smsRequestScheduleId: null,
        clientRequestId: null,
        senderId: "MyShop",
        mobileNumber: "306900000001",
        message: "Hello",
        masked: false,
        status: "delivered",
        errorDescription: "no error",
        credits: 1,
        createdAtUtc: "2026-12-26T10:00:00Z",
        createdAtInUserTimeZone: "2026-12-26T12:00:00+02:00",
        lastStatusUpdatedAtUtc: "2026-12-26T10:00:05Z",
        lastStatusUpdatedAtInUserTimeZone: "2026-12-26T12:00:05+02:00",
        ...overrides,
      };
    }

    function apiHas(...messages: object[]) {
      api.answerPathWith("/v1/messages", {
        status: 200,
        body: {
          requestId: "request-1",
          timeZone: "Europe/Athens",
          messages,
          pagination: { limit: 100, sort: "asc", hasMore: false, nextCursor: null },
        },
      });
    }

    const messagesRequests = () =>
      api.requests.filter(({ url }) => url?.startsWith("/v1/messages"));

    describe("the job that asks for missing statuses", () => {
      const onStatusUpdated = vi.fn();
      beforeAll(() => {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .subscribe("rayo_sms.status_updated", async ({ data }) => onStatusUpdated(data));
      });
      beforeEach(() => onStatusUpdated.mockClear());

      const deliveries = async () =>
        getContainer()
          .resolve(ContainerRegistrationKeys.PG_CONNECTION)("rayo_sms_delivery")
          .select("notification_id", "status", "error_description")
          .orderBy("notification_id");

      it("stores the final status once, and tells the store about it", async () => {
        const { id, requestId } = await sendSms();
        apiHas(message(requestId, { status: "not_delivered", errorDescription: "Absent" }));

        await updateSmsStatuses(getContainer());
        await updateSmsStatuses(getContainer());

        const expected = {
          notification_id: id,
          status: "not_delivered",
          error_description: "Absent",
        };
        expect(await deliveries()).toEqual([expected]);
        await vi.waitFor(() =>
          expect(onStatusUpdated).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ ...expected, request_id: requestId }),
          ),
        );
        // The second run had nothing left to ask about.
        expect(messagesRequests()).toHaveLength(1);
        expect(messagesRequests()[0]?.url).toContain(requestId);
      });

      it("keeps asking about an SMS that was only sent", async () => {
        const { requestId } = await sendSms();
        apiHas(message(requestId, { status: "sent" }));
        await updateSmsStatuses(getContainer());
        apiHas(message(requestId, { lastStatusUpdatedAtUtc: "2026-12-26T10:01:00Z" }));
        await updateSmsStatuses(getContainer());

        expect(await deliveries()).toEqual([
          expect.objectContaining({ status: "delivered", error_description: null }),
        ]);
      });

      it("does not store a status on the way", async () => {
        const { requestId } = await sendSms();
        apiHas(message(requestId, { status: "error" }));
        await updateSmsStatuses(getContainer());
        expect(await deliveries()).toEqual([]);
      });

      it("does not ask about an SMS that is new, or older than three days", async () => {
        await sendSms({ ago: MINUTE_MS });
        await sendSms({ ago: 73 * HOUR_MS });
        await updateSmsStatuses(getContainer());
        expect(messagesRequests()).toHaveLength(0);
      });

      it("asks about 100 SMS at a time", async () => {
        for (let sent = 0; sent < 101; sent++) await sendSms();
        apiHas();
        await updateSmsStatuses(getContainer());

        const asked = messagesRequests().map(
          ({ url }) =>
            new URL(url!, "http://localhost").searchParams.get("smsServerRequestId")!.split(",")
              .length,
        );
        expect(asked).toEqual([100, 1]);
      });

      it("does not ask about an SMS whose id is not from Rayo SMS", async () => {
        await sendSms({ requestId: "SM123" });
        const { id, requestId } = await sendSms();
        apiHas(message(requestId));
        await updateSmsStatuses(getContainer());
        expect(await deliveries()).toEqual([expect.objectContaining({ notification_id: id })]);
      });

      it("does not fail when the API refuses to answer", async () => {
        await sendSms();
        api.answerPathWith("/v1/messages", { status: 401, body: { error: "Unauthorized" } });
        await expect(updateSmsStatuses(getContainer())).resolves.toBeUndefined();
        expect(await deliveries()).toEqual([]);
      });
    });
  },
});
