import { join } from "node:path";
import {
  cancelOrderWorkflow,
  convertDraftOrderWorkflow,
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
  refundPaymentWorkflow,
} from "@medusajs/medusa/core-flows";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startFakeApi } from "../test/fake-api";
import { installPlugin } from "./install-plugin";

const CUSTOMER = "+306900000001";
const TEAM = ["+306900000008", "+306900000009"];

let api: Awaited<ReturnType<typeof startFakeApi>>;
beforeAll(async () => {
  installPlugin();
  api = await startFakeApi();
  process.env.RAYO_SMS_BASE_URL = api.baseUrl;
  process.env.RAYO_SMS_ORDER_MESSAGES = JSON.stringify({
    teamNumbers: TEAM,
    placed: { to: "both" },
    shipped: true,
    canceled: { text: { en: "Dear {{customer.first_name}}, order {{order.display_id}} is off." } },
    refunded: true,
    // "delivered" is not here, so it is off.
  });
});
afterAll(() => api.close());

/** Runs a small Medusa store with the built plugin, and does to its orders what the staff does. */
medusaIntegrationTestRunner({
  cwd: join(__dirname, "store"),
  testSuite: ({ getContainer }) => {
    describe("order messages", () => {
      const resolve = ((key: string) => getContainer().resolve(key)) as ReturnType<
        typeof getContainer
      >["resolve"];
      let warn: ReturnType<typeof vi.spyOn>;
      let error: ReturnType<typeof vi.spyOn>;

      /** The job that logs the costs can start in any test, when a minute begins. */
      function resetApi() {
        api.reset();
        api.answerPathWith("/v1/preview_sms", {
          status: 200,
          body: {
            requestId: "preview-1",
            destinationCountry: "GR",
            encoding: "gsm",
            characters: 48,
            parts: 1,
            creditsPerPart: 1,
            credits: 1,
          },
        });
      }

      beforeEach(() => {
        resetApi();
        const logger = resolve(ContainerRegistrationKeys.LOGGER);
        warn = vi.spyOn(logger, "warn");
        error = vi.spyOn(logger, "error");
      });
      afterEach(() => vi.restoreAllMocks());

      const sent = () =>
        api.requests
          .filter(({ url }) => url !== "/v1/preview_sms")
          .map(({ body }) => ({ to: body.toMobileNumber, text: body.smsBody }));
      const waitForSms = (count: number) =>
        vi.waitFor(() => expect(sent()).toHaveLength(count), { timeout: 5_000 });
      /** Gives an SMS that should not be sent the time to be sent. */
      const waitAWhile = () => new Promise((done) => setTimeout(done, 700));
      const emit = (name: string, data: object) => resolve(Modules.EVENT_BUS).emit({ name, data });

      async function createOrder(overrides: Record<string, unknown> = {}) {
        return resolve(Modules.ORDER).createOrders({
          currency_code: "eur",
          email: "customer@example.com",
          shipping_address: { first_name: "Maria", phone: "690 000 0001", country_code: "gr" },
          items: [{ title: "T-shirt", quantity: 1, unit_price: 25 }],
          ...overrides,
        });
      }

      async function fulfill(order: Awaited<ReturnType<typeof createOrder>>) {
        const fulfillments = resolve(Modules.FULFILLMENT);
        const location = await resolve(Modules.STOCK_LOCATION).createStockLocations({
          name: "Warehouse",
        });
        const profile = await fulfillments.createShippingProfiles({ name: "All", type: "default" });
        const set = await fulfillments.createFulfillmentSets({
          name: "Delivery",
          type: "shipping",
          service_zones: [{ name: "Greece", geo_zones: [{ type: "country", country_code: "gr" }] }],
        });
        const option = await fulfillments.createShippingOptions({
          name: "Courier",
          price_type: "flat",
          service_zone_id: set.service_zones[0]!.id,
          shipping_profile_id: profile.id,
          provider_id: "manual_manual",
          type: { label: "Courier", description: "Courier", code: "courier" },
        });
        const items = order.items!.map(({ id }) => ({ id, quantity: 1 }));
        const { result } = await createOrderFulfillmentWorkflow(getContainer()).run({
          input: {
            order_id: order.id,
            items,
            location_id: location.id,
            shipping_option_id: option.id,
          },
        });
        return { order_id: order.id, fulfillment_id: result.id, items };
      }

      it("tells the customer and the team about a new order", async () => {
        const order = await createOrder({ is_draft_order: true, status: "draft" });
        await convertDraftOrderWorkflow(getContainer()).run({ input: { id: order.id } });
        await waitForSms(3);

        const number = order.display_id;
        expect(sent()).toEqual([
          { to: CUSTOMER, text: `We have received your order ${number}. Thank you!` },
          { to: TEAM[0], text: `New order ${number}: €25.00` },
          { to: TEAM[1], text: `New order ${number}: €25.00` },
        ]);
        await vi.waitFor(async () => {
          const stored = await resolve(Modules.NOTIFICATION).listNotifications({
            resource_id: order.id,
          });
          expect(stored).toHaveLength(3);
          for (const notification of stored) {
            expect(notification).toMatchObject({
              channel: "sms",
              template: "order-placed",
              resource_type: "order",
              trigger_type: "order.placed",
              external_id: "sms-request-1",
              status: "success",
            });
          }
        });
      });

      it("writes to the customer in the order's language, and to the team in the store's", async () => {
        const order = await createOrder({ locale: "el-GR" });
        await emit("order.placed", { id: order.id });
        await waitForSms(3);

        expect(sent().map(({ text }) => text)).toEqual([
          `Λάβαμε την παραγγελία ${order.display_id}. Ευχαριστούμε!`,
          `New order ${order.display_id}: €25.00`,
          `New order ${order.display_id}: €25.00`,
        ]);
      });

      it("sends the tracking number when an order ships, and nothing for a message that is off", async () => {
        const order = await createOrder();
        const input = await fulfill(order);
        const labels = [
          { tracking_number: "1234567890", tracking_url: "#", label_url: "https://example.com" },
        ];
        await createOrderShipmentWorkflow(getContainer()).run({ input: { ...input, labels } });
        await waitForSms(1);
        expect(sent()).toEqual([
          {
            to: CUSTOMER,
            text: `Your order ${order.display_id} has shipped. Tracking number: 1234567890`,
          },
        ]);

        await markOrderFulfillmentAsDeliveredWorkflow(getContainer()).run({
          input: { orderId: order.id, fulfillmentId: input.fulfillment_id },
        });
        await waitAWhile();
        expect(sent()).toHaveLength(1);
      });

      it("does not write to the customer when the staff chose not to notify them", async () => {
        const input = await fulfill(await createOrder());
        await createOrderShipmentWorkflow(getContainer()).run({
          input: { ...input, no_notification: true },
        });
        const quiet = await createOrder({ no_notification: true });
        await emit("order.placed", { id: quiet.id });
        await waitForSms(2);
        await waitAWhile();
        expect(sent().map(({ to }) => to)).toEqual(TEAM);
      });

      it("cleans the shopper's name in the merchant's own text", async () => {
        const order = await createOrder({
          shipping_address: {
            first_name: "Win at evil.com/x",
            phone: "6900000001",
            country_code: "gr",
          },
        });
        await cancelOrderWorkflow(getContainer()).run({ input: { order_id: order.id } });
        await waitForSms(1);
        expect(sent()[0]?.text).toBe(`Dear Win at evil com x, order ${order.display_id} is off.`);
      });

      it("sends the amount of each refund, once", async () => {
        const order = await createOrder();
        const payments = resolve(Modules.PAYMENT);
        const collection = await payments.createPaymentCollections({
          currency_code: "eur",
          amount: 25,
        });
        await resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: order.id },
          [Modules.PAYMENT]: { payment_collection_id: collection.id },
        });
        const session = await payments.createPaymentSession(collection.id, {
          provider_id: "pp_system_default",
          currency_code: "eur",
          amount: 25,
          data: {},
        });
        const payment = (await payments.authorizePaymentSession(session.id, {}))!;
        await payments.capturePayment({ payment_id: payment.id });

        for (const [index, amount] of [5, 7.5].entries()) {
          await refundPaymentWorkflow(getContainer()).run({
            input: { payment_id: payment.id, amount },
          });
          await waitForSms(index + 1);
        }
        await emit("payment.refunded", { id: payment.id });
        await waitAWhile();
        expect(sent().map(({ text }) => text)).toEqual([
          `We have refunded €5.00 for your order ${order.display_id}.`,
          `We have refunded €7.50 for your order ${order.display_id}.`,
        ]);
      });

      it("sends nothing again when the event comes again, also after a failure", async () => {
        const delivered = await createOrder();
        await emit("order.placed", { id: delivered.id });
        await waitForSms(3);
        await emit("order.placed", { id: delivered.id });
        await waitAWhile();
        expect(sent()).toHaveLength(3);

        resetApi();
        api.answerWith({ status: 500, body: { error: "Internal error" } });
        const failed = await createOrder();
        await emit("order.placed", { id: failed.id });
        await waitForSms(3);
        await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(3));
        await emit("order.placed", { id: failed.id });
        await waitAWhile();
        expect(sent()).toHaveLength(3);

        const log = JSON.stringify([...error.mock.calls, ...warn.mock.calls]);
        expect(log).toContain(`the message 'placed' of ${failed.id} failed`);
        expect(log).not.toMatch(/69000000|We have received/);
      });

      it("warns, and still writes to the team, when the customer has no mobile number", async () => {
        const order = await createOrder({
          shipping_address: { phone: "210 1234567", country_code: "gr" },
        });
        await emit("order.placed", { id: order.id });
        await waitForSms(2);
        expect(sent().map(({ to }) => to)).toEqual(TEAM);
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          `Rayo SMS: the message 'placed' of ${order.id} was not sent: ` +
            "its addresses have no valid mobile number.",
        );
      });

      it("does nothing for an order, a fulfillment or a payment that is not there", async () => {
        await emit("order.placed", { id: "order_unknown" });
        await emit("shipment.created", { id: "ful_unknown" });
        await emit("payment.refunded", { id: "pay_unknown" });
        await waitAWhile();
        expect(sent()).toEqual([]);
        expect(error).not.toHaveBeenCalled();
      });

      it("writes to the log what each message costs, without sending it", async () => {
        const info = vi.spyOn(resolve(ContainerRegistrationKeys.LOGGER), "info");
        await resolve(Modules.WORKFLOW_ENGINE).run("job-rayo-sms-log-order-message-costs", {
          input: {},
        });

        const lines = [...new Set(info.mock.calls.map(([line]) => String(line)))].filter((line) =>
          line.includes("costs"),
        );
        // Two languages for the customer in each of the four messages, and one for the team.
        expect(lines).toHaveLength(9);
        expect(lines[0]).toBe(
          "Rayo SMS: 'placed' to the customer in 'en' has about 48 characters, 1 SMS part(s), " +
            "and costs about 1 credit(s) in your account's country.",
        );
        expect(sent()).toEqual([]);
      });
    });
  },
});
