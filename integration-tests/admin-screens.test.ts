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

/** Runs a small Medusa store with the built plugin, and calls it as its admin does. */
medusaIntegrationTestRunner({
  cwd: join(__dirname, "store"),
  testSuite: ({ api: store, getContainer }) => {
    let auth: { username: string; password: string };

    beforeEach(async () => {
      api.reset();
      const key = await getContainer()
        .resolve(Modules.API_KEY)
        .createApiKeys({ title: "test", type: "secret", created_by: "test" });
      auth = { username: key.token, password: "" };
    });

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

    async function list(query = "") {
      const response = await store.get(`/admin/rayo-sms/messages${query}`, {
        auth,
        validateStatus: () => true,
      });
      return { status: response.status, ...response.data };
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

    describe("GET /admin/rayo-sms/messages", () => {
      it("is only for admin users", async () => {
        const response = await store.get("/admin/rayo-sms/messages", {
          validateStatus: () => true,
        });
        expect(response.status).toBe(401);
      });

      it("lists only the store's SMS, the newest first, with their text", async () => {
        const older = await sendSms({ ago: 2 * HOUR_MS });
        const newer = await sendSms();
        const email = await sendSms();
        await getContainer()
          .resolve(ContainerRegistrationKeys.PG_CONNECTION)("notification")
          .where({ id: email.id })
          .update({ provider_id: null, channel: "email" });
        apiHas(
          message(older.requestId, { message: "*****", masked: true }),
          message(newer.requestId, { message: "Your order has shipped." }),
        );

        const { messages, count, texts_available } = await list();
        expect({ count, texts_available }).toEqual({ count: 2, texts_available: true });
        expect(messages).toEqual([
          expect.objectContaining({
            id: newer.id,
            to: "+30 690 000 0001",
            // No callback has come yet, so this is what the API says now.
            status: "delivered",
            error_description: null,
            text: "Your order has shipped.",
            text_masked: false,
          }),
          expect.objectContaining({ id: older.id, text: null, text_masked: true }),
        ]);
      });

      it("shows the texts next to an SMS whose id is not from Rayo SMS", async () => {
        // Such as one that the store sent through another service, with a provider of the same id.
        const other = await sendSms({ ago: 2 * HOUR_MS, requestId: "SM123" });
        const { id, requestId } = await sendSms();
        apiHas(message(requestId));
        expect(await list()).toMatchObject({
          texts_available: true,
          messages: [
            { id, status: "delivered", text: "Hello" },
            { id: other.id, status: "accepted", text: null },
          ],
        });
      });

      it("works without the texts when the API does not answer", async () => {
        const { id } = await sendSms();
        api.answerPathWith("/v1/messages", { status: 500, body: "down" });
        expect(await list()).toMatchObject({
          status: 200,
          texts_available: false,
          messages: [{ id, status: "accepted", text: null }],
        });
      });

      it("tells when Rayo SMS never created an SMS", async () => {
        const old = await sendSms({ ago: 11 * MINUTE_MS });
        const young = await sendSms({ ago: MINUTE_MS });
        apiHas();
        expect((await list()).messages).toMatchObject([
          { id: young.id, status: "accepted" },
          { id: old.id, status: "no_sms" },
        ]);
      });

      it("shows a send that failed", async () => {
        api.answerPathWith("/v1/send_sms", { status: 422, body: { error: "Wrong sender" } });
        await getContainer()
          .resolve(Modules.NOTIFICATION)
          .createNotifications({
            to: "+306900000001",
            channel: "sms",
            template: "test",
            content: { text: "Hello" },
          })
          .catch(() => undefined);
        expect(await list("?status=send_failed")).toMatchObject({
          count: 1,
          messages: [{ status: "send_failed" }],
        });
      });

      it("filters by number, status, date and order, and gives pages", async () => {
        const first = await sendSms({ ago: 48 * HOUR_MS });
        const second = await sendSms({
          to: "+306911111111",
          resource_type: "order",
          resource_id: "order_1",
        });
        await sendSms({ to: "+306922222222", resource_type: "customer", resource_id: "order_1" });
        apiHas(message(first.requestId));
        await updateSmsStatuses(getContainer());

        const idsOf = async (query: string) =>
          (await list(query)).messages.map(({ id }: { id: string }) => id);
        expect(await idsOf("?q=690%20000")).toEqual([first.id]);
        expect(await idsOf("?q=0030690")).toEqual([first.id]);
        expect(await idsOf("?status=delivered,not_delivered")).toEqual([first.id]);
        expect(await idsOf("?order_id=order_1")).toEqual([second.id]);
        const dayAgo = encodeURIComponent(new Date(Date.now() - 24 * HOUR_MS).toISOString());
        expect(await idsOf(`?date_to=${dayAgo}`)).toEqual([first.id]);
        expect(await idsOf(`?date_from=${dayAgo}`)).toHaveLength(2);
        expect(await list("?limit=1&offset=2")).toMatchObject({
          count: 3,
          limit: 1,
          offset: 2,
          messages: [{ id: first.id }],
        });
      });

      it.each(["?limit=101", "?status=wrong", "?q=abc", "?date_from=2026-12-01"])(
        "refuses %s",
        async (query) => expect((await list(query)).status).toBe(400),
      );
    });

    describe("GET /admin/rayo-sms/balance", () => {
      const balance = async () => (await store.get("/admin/rayo-sms/balance", { auth })).data;
      const apiHasCredits = (credits: number) =>
        api.answerPathWith("/v1/balance_in_credits", {
          status: 200,
          body: { request_id: "request-1", balance: { credits } },
        });

      it("tells whether the credits are low", async () => {
        apiHasCredits(100);
        expect(await balance()).toEqual({ credits: 100, is_low: false });
        apiHasCredits(99.5);
        expect(await balance()).toEqual({ credits: 99.5, is_low: true });
      });

      it("knows no balance when the API does not answer", async () => {
        api.answerPathWith("/v1/balance_in_credits", { status: 500, body: "down" });
        expect(await balance()).toEqual({ credits: null, is_low: false });
      });
    });
  },
});
