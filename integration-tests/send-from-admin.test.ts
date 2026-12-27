import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptedAs, scheduledAs, startFakeApi } from "../test/fake-api";
import type { RayoSmsModuleService } from "../src/modules/rayo-sms/service";
import { installPlugin } from "./install-plugin";

/** The built job, as Medusa runs it. */
const { default: updateSmsStatuses } = createRequire(__filename)(
  "../.medusa/server/src/jobs/update-sms-statuses",
) as typeof import("../src/jobs/update-sms-statuses");

const NUMBER = "+306900000001";
const TEXT = "Your order is ready.";
const MINUTE_MS = 60_000;

let api: Awaited<ReturnType<typeof startFakeApi>>;
beforeAll(async () => {
  installPlugin();
  api = await startFakeApi();
  process.env.RAYO_SMS_BASE_URL = api.baseUrl;
  process.env.RAYO_SMS_SEND_FROM_ADMIN = "true";
});
afterAll(() => api.close());

/** Runs a small Medusa store with the built plugin, and calls it as its admin does. */
medusaIntegrationTestRunner({
  cwd: join(__dirname, "store"),
  testSuite: ({ api: store, getContainer }) => {
    describe("sending from the admin", () => {
      let auth: { username: string; password: string };
      let requestId: string;

      beforeEach(async () => {
        api.reset();
        requestId = randomUUID();
        api.answerPathWith("/v1/send_sms", acceptedAs(requestId));
        apiHas();
        const key = await getContainer()
          .resolve(Modules.API_KEY)
          .createApiKeys({ title: "test", type: "secret", created_by: "test" });
        auth = { username: key.token, password: "" };
      });
      afterEach(() => vi.restoreAllMocks());

      async function call(method: string, path: string, data?: object) {
        const { status, data: body } = await store.request({
          method,
          url: `/admin/rayo-sms/${path}`,
          data,
          auth,
          validateStatus: () => true,
        });
        return { status, body };
      }

      function message(overrides: Record<string, unknown> = {}) {
        return {
          id: "message-1",
          smsServerRequestId: requestId,
          smsRequestScheduleId: null,
          mobileNumber: "306900000001",
          message: TEXT,
          masked: false,
          status: "delivered",
          errorDescription: "no error",
          lastStatusUpdatedAtUtc: "2026-12-26T10:00:05Z",
          ...overrides,
        };
      }

      function apiHas(...messages: object[]) {
        api.answerPathWith("/v1/messages", {
          status: 200,
          body: {
            requestId: "request-1",
            messages,
            pagination: { limit: 100, sort: "asc", hasMore: false, nextCursor: null },
          },
        });
      }

      const requestsTo = (path: string) => api.requests.filter(({ url }) => url!.startsWith(path));
      const sent = () => requestsTo("/v1/send_sms").map(({ body }) => body);
      const list = async (query = "") => (await call("GET", `messages${query}`)).body;
      const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE_MS);

      /** Schedules an SMS, and returns the ids of its notification and its schedule. */
      async function schedule(overrides: object = {}) {
        const scheduleId = randomUUID();
        api.answerPathWith("/v1/send_sms", scheduledAs(scheduleId));
        const { status, body } = await call("POST", "messages", {
          to: NUMBER,
          text: TEXT,
          send_at: inMinutes(60).toISOString(),
          ...overrides,
        });
        expect(status).toBe(200);
        api.answerPathWith(`/v1/sms_request_schedules/${scheduleId}`, deleted(scheduleId));
        return { id: body.id as string, scheduleId };
      }

      function deleted(smsRequestScheduleId: string) {
        const result = { resultCode: "1", resultDescription: "SUCCESS", smsRequestScheduleId };
        return { status: 200, body: { result } };
      }

      /** Makes the time of a scheduled SMS pass. */
      async function passTime(id: string, minutes: number) {
        await knex()("notification")
          .where({ id })
          .update({ provider_data: { send_at: inMinutes(-minutes).toISOString() } });
      }
      const knex = () => getContainer().resolve(ContainerRegistrationKeys.PG_CONNECTION);
      const storedTexts = () => knex()("rayo_sms_schedule").pluck("text");

      it("sends one SMS, and lists it with what it is about", async () => {
        expect((await call("GET", "sending")).body).toEqual({ enabled: true, simulate: false });

        const { status, body } = await call("POST", "messages", {
          to: " +30 690 000 0001 ",
          text: ` ${TEXT}\n`,
          order_id: "order_1",
        });
        expect({ status, body }).toEqual({
          status: 200,
          body: { id: expect.stringMatching(/^noti_/), simulated: false },
        });
        expect(sent()).toEqual([
          expect.objectContaining({
            toMobileNumber: NUMBER,
            smsBody: TEXT,
            clientRequestId: body.id,
          }),
        ]);
        expect(sent()[0]).not.toHaveProperty("schedule");

        apiHas(message());
        expect((await list("?order_id=order_1")).messages).toEqual([
          expect.objectContaining({
            id: body.id,
            status: "delivered",
            text: TEXT,
            send_at: null,
          }),
        ]);
        // Rayo SMS has the text, so the store keeps none.
        expect(await storedTexts()).toEqual([]);
      });

      it("sends from the sender that the admin chose, or else from the default one", async () => {
        await call("POST", "messages", { to: NUMBER, text: "One", from: "Other" });
        await call("POST", "messages", { to: NUMBER, text: "Two" });
        await getContainer().resolve<RayoSmsModuleService>("rayoSms").saveSender("Saved");
        await call("POST", "messages", { to: NUMBER, text: "Three" });
        expect(sent().map(({ fromLabel }) => fromLabel)).toEqual(["Other", "MyShop", "Saved"]);
        expect((await list()).messages.map(({ from }: { from: string }) => from)).toEqual([
          "Saved",
          "MyShop",
          "Other",
        ]);
      });

      it("lists the sender of an SMS that the store's own code left to the provider", async () => {
        await getContainer()
          .resolve(Modules.NOTIFICATION)
          .createNotifications({
            to: NUMBER,
            channel: "sms",
            template: "reminder",
            content: { text: TEXT },
          });
        expect((await list()).messages[0].from).toBeNull();
        apiHas(message({ senderId: "MyShop" }));
        expect((await list()).messages[0].from).toBe("MyShop");
      });

      it("refuses the text that Rayo SMS would not send again, unless it is for later", async () => {
        apiHas(message({ message: "Another text" }), message());
        const again = await call("POST", "messages", { to: NUMBER, text: TEXT });
        expect(again.status).toBe(400);
        expect(again.body.message).toContain("less than 6 hours ago");
        expect(sent()).toHaveLength(0);
        const { searchParams } = new URL(requestsTo("/v1/messages")[0]!.url!, "http://localhost");
        expect(searchParams.get("mobileNumber")).toBe("306900000001");
        const since = Date.now() - Date.parse(searchParams.get("dateFrom")!);
        expect(since / (60 * MINUTE_MS)).toBeCloseTo(6, 1);

        await schedule();
        expect(sent()).toHaveLength(1);
      });

      it("sends when Rayo SMS cannot tell whether the text was sent before", async () => {
        const warn = vi.spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "warn");
        api.answerPathWith("/v1/messages", { status: 503, body: { error: `for ${NUMBER}` } });
        expect((await call("POST", "messages", { to: NUMBER, text: TEXT })).status).toBe(200);
        expect(sent()).toHaveLength(1);
        expect(warn).toHaveBeenCalled();
        expect(JSON.stringify(warn.mock.calls)).not.toMatch(/69000000|order is ready/);
      });

      it("says why an SMS was not sent, and sends it once", async () => {
        api.answerPathWith("/v1/send_sms", { status: 402, body: { error: "Not enough credits" } });
        const failed = await call("POST", "messages", { to: NUMBER, text: TEXT });
        expect(failed.status).toBe(400);
        expect(failed.body.message).toContain("Not enough credits");
        expect(failed.body.message).not.toMatch(/noti_|69000000/);
        expect(sent()).toHaveLength(1);
        expect((await list()).messages[0].status).toBe("send_failed");
      });

      it.each([
        ["no country code", { to: "6900000001" }],
        ["two numbers", { to: `${NUMBER},+306900000002` }],
        ["no text", { text: "  " }],
        ["a text that is too long", { text: "a".repeat(1001) }],
        ["a time without its offset", { send_at: "2099-01-01T10:00:00" }],
        ["a time that is too close", { send_at: inMinutes(4).toISOString() }],
        ["a time in the past", { send_at: "2020-01-01T10:00:00Z" }],
        ["an empty sender", { from: " " }],
      ])("refuses %s", async (_, overrides) => {
        const { status } = await call("POST", "messages", {
          to: NUMBER,
          text: TEXT,
          ...overrides,
        });
        expect(status).toBe(400);
        expect(sent()).toHaveLength(0);
      });

      it("schedules an SMS, and lists it with its time and its text", async () => {
        const sendAt = inMinutes(90);
        const { id } = await schedule({ send_at: sendAt.toISOString() });
        expect(sent()[0]).toMatchObject({
          clientRequestId: id,
          schedule: { type: "one_off", startsAt: sendAt.toISOString() },
        });

        api.requests.length = 0;
        const { messages, texts_available } = await list("?status=scheduled");
        expect(messages).toEqual([
          expect.objectContaining({
            id,
            status: "scheduled",
            send_at: sendAt.toISOString(),
            text: TEXT,
          }),
        ]);
        expect(messages[0]).not.toHaveProperty("scheduled_text");
        expect(texts_available).toBe(true);

        // There is nothing to ask about before its time.
        await updateSmsStatuses(getContainer());
        expect(requestsTo("/v1/messages")).toHaveLength(0);
      });

      it("follows a scheduled SMS after its time, and then forgets its text", async () => {
        const { id, scheduleId } = await schedule();
        await passTime(id, 10);
        apiHas(message({ smsRequestScheduleId: scheduleId }));

        api.requests.length = 0;
        expect((await list()).messages[0]).toMatchObject({ status: "delivered", text: TEXT });
        expect(requestsTo("/v1/messages")[0]!.url).toContain(`smsRequestScheduleId=${scheduleId}`);

        expect(await storedTexts()).toEqual([TEXT]);
        await updateSmsStatuses(getContainer());
        expect(await storedTexts()).toEqual([null]);
        // Its request is known by now, so it is asked about together with the others.
        api.requests.length = 0;
        expect((await list("?status=delivered")).messages[0].text).toBe(TEXT);
        expect(requestsTo("/v1/messages")[0]!.url).toContain(`smsServerRequestId=${requestId}`);
      });

      it("tells when a scheduled SMS did not go out", async () => {
        const { id } = await schedule();
        await passTime(id, 10);
        expect((await list()).messages[0].status).toBe("accepted");
        await passTime(id, 20);
        expect((await list()).messages[0].status).toBe("no_sms");
      });

      it("cancels a scheduled SMS, once", async () => {
        const { id, scheduleId } = await schedule();
        for (let time = 0; time < 2; time++) {
          expect(await call("POST", `messages/${id}/cancel`)).toEqual({
            status: 200,
            body: { id, status: "canceled" },
          });
        }
        expect(requestsTo("/v1/sms_request_schedules/")).toEqual([
          expect.objectContaining({
            method: "DELETE",
            url: `/v1/sms_request_schedules/${scheduleId}`,
          }),
        ]);
        expect((await list("?status=canceled")).messages[0]).toMatchObject({ id, text: TEXT });

        await passTime(id, 20);
        api.requests.length = 0;
        await updateSmsStatuses(getContainer());
        expect((await list()).messages[0].status).toBe("canceled");
        expect(requestsTo("/v1/messages")).toHaveLength(0);
      });

      it.each([
        ["was canceled elsewhere", 404, 200, "canceled"],
        ["has gone out", 422, 400, "scheduled"],
        ["may still go out, because the API failed", 500, 400, "scheduled"],
      ])("knows that an SMS %s", async (_, answer, status, listed) => {
        const { id, scheduleId } = await schedule();
        const path = `/v1/sms_request_schedules/${scheduleId}`;
        api.answerPathWith(path, { status: answer, body: { error: "No" } });
        expect((await call("POST", `messages/${id}/cancel`)).status).toBe(status);
        expect(requestsTo(path)).toHaveLength(1);
        expect((await list()).messages[0].status).toBe(listed);
      });

      it("does not cancel an SMS that was sent at once, or that is not there", async () => {
        const { body } = await call("POST", "messages", { to: NUMBER, text: TEXT });
        expect((await call("POST", `messages/${body.id}/cancel`)).status).toBe(400);
        expect((await call("POST", "messages/noti_unknown/cancel")).status).toBe(404);
        expect(requestsTo("/v1/sms_request_schedules")).toHaveLength(0);
      });

      it("lets the store's own code schedule and the admin cancel", async () => {
        const scheduleId = randomUUID();
        api.answerPathWith("/v1/send_sms", scheduledAs(scheduleId));
        api.answerPathWith(`/v1/sms_request_schedules/${scheduleId}`, deleted(scheduleId));
        const { id } = await getContainer()
          .resolve(Modules.NOTIFICATION)
          .createNotifications({
            to: NUMBER,
            channel: "sms",
            template: "reminder",
            content: { text: TEXT },
            provider_data: { send_at: "2099-01-01T10:00:00+02:00" },
          });
        expect((await list()).messages[0]).toMatchObject({
          status: "scheduled",
          send_at: "2099-01-01T08:00:00.000Z",
          text: null,
        });
        expect((await call("POST", `messages/${id}/cancel`)).status).toBe(200);
        expect((await list()).messages[0].status).toBe("canceled");
      });

      it("gives the length and the cost of a text", async () => {
        const cost = { characters: 20, parts: 1, credits: 1, encoding: "gsm" };
        api.answerPathWith("/v1/preview_sms", { status: 200, body: cost });
        expect((await call("POST", "cost", { text: `${TEXT} `, to: NUMBER })).body).toEqual({
          cost,
          cost_problem: null,
        });
        expect(requestsTo("/v1/preview_sms")[0]!.body).toEqual({
          smsBody: TEXT,
          toMobileNumber: NUMBER,
        });
      });

      it("finds the number of an order's customer and of a customer", async () => {
        const order = await getContainer()
          .resolve(Modules.ORDER)
          .createOrders({
            currency_code: "eur",
            shipping_address: { phone: "690 000 0001", country_code: "gr" },
            items: [{ title: "T-shirt", quantity: 1, unit_price: 25 }],
          });
        expect((await call("GET", `orders/${order.id}/recipient`)).body).toEqual({ to: NUMBER });

        const customers = getContainer().resolve(Modules.CUSTOMER);
        const [own, byAddress, none] = await customers.createCustomers([
          {
            email: "a@example.com",
            phone: "690 000 0001",
            addresses: [{ phone: "+306900000002", country_code: "gr" }],
          },
          {
            email: "b@example.com",
            addresses: [
              { phone: "+306900000003", country_code: "gr" },
              { phone: "690 000 0001", country_code: "gr", is_default_shipping: true },
            ],
          },
          { email: "c@example.com" },
        ]);
        const recipientOf = async ({ id }: { id: string }) =>
          (await call("GET", `customers/${id}/recipient`)).body.to;
        expect(await recipientOf(own!)).toBe(NUMBER);
        expect(await recipientOf(byAddress!)).toBe(NUMBER);
        expect(await recipientOf(none!)).toBeNull();
        expect(await recipientOf({ id: "cus_unknown" })).toBeNull();
      });

      it("is only for admin users", async () => {
        auth = { username: "nobody", password: "" };
        for (const [method, path] of [
          ["GET", "sending"],
          ["POST", "messages"],
          ["POST", "messages/noti_1/cancel"],
          ["POST", "cost"],
          ["GET", "orders/order_1/recipient"],
          ["GET", "customers/cus_1/recipient"],
        ] as const) {
          expect((await call(method, path, {})).status).toBe(401);
        }
        expect(api.requests).toHaveLength(0);
      });
    });
  },
});
