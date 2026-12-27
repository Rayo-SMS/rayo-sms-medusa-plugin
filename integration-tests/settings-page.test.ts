import { join } from "node:path";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startFakeApi, usableSenderIds } from "../test/fake-api";
import { installPlugin } from "./install-plugin";

const CUSTOMER = "+306900000001";
const TEAM = "+306900000009";
const PREVIEW = {
  requestId: "preview-1",
  destinationCountry: "GR",
  encoding: "gsm",
  characters: 48,
  parts: 1,
  creditsPerPart: 1,
  credits: 1,
};

let api: Awaited<ReturnType<typeof startFakeApi>>;
beforeAll(async () => {
  installPlugin();
  api = await startFakeApi();
  process.env.RAYO_SMS_BASE_URL = api.baseUrl;
  // What a developer has set up: one text for every order, and the team without a message.
  process.env.RAYO_SMS_ORDER_MESSAGES = JSON.stringify({
    teamNumbers: [TEAM],
    placed: { text: "Thanks for {{order.display_id}}!" },
  });
});
afterAll(() => api.close());

/** Runs a small Medusa store with the built plugin, and calls it as its settings page does. */
medusaIntegrationTestRunner({
  cwd: join(__dirname, "store"),
  testSuite: ({ api: store, getContainer }) => {
    describe("the settings page", () => {
      let auth: { username: string; password: string };

      beforeEach(async () => {
        api.reset();
        api.answerPathWith("/v1/preview_sms", { status: 200, body: PREVIEW });
        api.answerPathWith("/v1/sender_ids", usableSenderIds("Rayo", "MyShop", "+306900000005"));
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
      const settingsOf = async (message: string) =>
        (await call("GET", "settings")).body.messages.find(
          (one: { message: string }) => one.message === message,
        );
      const sent = () => api.requests.filter(({ url }) => url === "/v1/send_sms");
      const senderOfSettings = async () => (await call("GET", "settings")).body.sender;

      /** Places an order, and returns the texts that go out for it. */
      async function placeOrder(count: number, locale?: string) {
        api.requests.length = 0;
        const order = await getContainer()
          .resolve(Modules.ORDER)
          .createOrders({
            currency_code: "eur",
            locale,
            shipping_address: { phone: CUSTOMER, country_code: "gr" },
            items: [{ title: "T-shirt", quantity: 1, unit_price: 25 }],
          });
        await getContainer()
          .resolve(Modules.EVENT_BUS)
          .emit({ name: "order.placed", data: { id: order.id } });
        if (count === 0) await new Promise((done) => setTimeout(done, 700));
        else await vi.waitFor(() => expect(sent()).toHaveLength(count), { timeout: 5_000 });
        return sent().map(({ body }) =>
          String(body.smsBody).replace(String(order.display_id), "<number>"),
        );
      }

      const PLACED = {
        enabled: true,
        to: "customer",
        text: { en: "Hello {{order.display_id}}", el: "Γεια {{order.display_id}}" },
        team_text: "New {{order.display_id}}",
      };

      it("starts with what medusa-config.ts has, and the plugin's own texts", async () => {
        const { status, body } = await call("GET", "settings");
        expect(status).toBe(200);
        expect(body).toMatchObject({
          simulate: false,
          general: {
            language: "en",
            team_numbers: [TEAM],
            is_saved: false,
            is_configured: true,
          },
        });
        expect(body.messages.map(({ message }: { message: string }) => message)).toEqual([
          "placed",
          "shipped",
          "delivered",
          "canceled",
          "refunded",
        ]);
        expect(await settingsOf("placed")).toMatchObject({
          enabled: true,
          to: "customer",
          text: { en: "Thanks for {{order.display_id}}!" },
          is_saved: false,
          is_configured: true,
          problem: null,
        });
        expect(await settingsOf("shipped")).toMatchObject({
          enabled: false,
          text: { en: expect.stringContaining("shipped"), el: expect.stringContaining("στάλθηκε") },
          placeholders: expect.arrayContaining(["tracking.number"]),
          is_configured: false,
        });
        expect(await placeOrder(1, "el")).toEqual(["Thanks for <number>!"]);
      });

      it("uses what was saved, and medusa-config.ts again after a reset", async () => {
        const saved = await call("POST", "settings/messages/placed", { ...PLACED, to: "both" });
        expect(saved.status).toBe(200);
        expect(await settingsOf("placed")).toMatchObject({
          ...PLACED,
          to: "both",
          is_saved: true,
          is_configured: true,
        });
        expect(await placeOrder(2, "el")).toEqual(["Γεια <number>", "New <number>"]);

        await call("POST", "settings/messages/placed", { ...PLACED, enabled: false });
        expect(await placeOrder(0)).toEqual([]);

        expect((await call("DELETE", "settings/messages/placed")).status).toBe(200);
        expect(await settingsOf("placed")).toMatchObject({ is_saved: false, to: "customer" });
        expect(await placeOrder(1)).toEqual(["Thanks for <number>!"]);
      });

      it("keeps one setting when two admins save at the same time", async () => {
        const answers = await Promise.all(
          ["A", "B", "C"].map((text) =>
            call("POST", "settings/messages/placed", { ...PLACED, text: { en: text } }),
          ),
        );
        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
        const rows = await getContainer().resolve(ContainerRegistrationKeys.PG_CONNECTION)(
          "rayo_sms_setting",
        );
        expect(rows).toHaveLength(1);
      });

      it("saves the language and the team, and sends with them", async () => {
        const second = "+30 690 000 0008";
        const { body } = await call("POST", "settings/general", {
          language: "el",
          team_numbers: [second],
        });
        expect(body.general).toEqual({
          language: "el",
          team_numbers: [second],
          is_saved: true,
          is_configured: true,
        });
        // The one text of medusa-config.ts still goes to every order.
        expect(await placeOrder(1, "en")).toEqual(["Thanks for <number>!"]);

        await call("POST", "settings/messages/placed", { ...PLACED, to: "both" });
        expect(await placeOrder(2, "de")).toEqual(["Γεια <number>", "New <number>"]);
        expect(sent()[1]?.body.toMobileNumber).toBe("+306900000008");
      });

      it("lists the senders that an SMS can go out from, by name", async () => {
        expect((await call("GET", "senders")).body).toEqual({
          default_sender: "MyShop",
          is_default_usable: true,
          senders: ["+306900000005", "MyShop", "Rayo"],
        });
        const { searchParams } = new URL(api.requests[0]!.url!, "http://localhost");
        expect(searchParams.get("usable")).toBe("true");

        api.answerPathWith("/v1/sender_ids", usableSenderIds("MYSHOP"));
        expect((await call("GET", "senders")).body.is_default_usable).toBe(true);
        api.answerPathWith("/v1/sender_ids", usableSenderIds("Rayo"));
        expect((await call("GET", "senders")).body.is_default_usable).toBe(false);
      });

      it("knows the default sender also when Rayo SMS does not answer", async () => {
        const warn = vi.spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "warn");
        api.answerPathWith("/v1/sender_ids", { status: 503, body: {} });
        expect(await call("GET", "senders")).toEqual({
          status: 200,
          body: { default_sender: "MyShop", is_default_usable: null, senders: null },
        });
        expect(warn).toHaveBeenCalledTimes(1);
      });

      it("sends from the default sender that was saved, except for the store's own code", async () => {
        const ofConfig = {
          sender: "MyShop",
          configured_sender: "MyShop",
          is_saved: false,
          is_configured: true,
        };
        expect(await senderOfSettings()).toEqual(ofConfig);

        // It is saved as the account has it.
        const { status, body } = await call("POST", "settings/sender", { sender: " rayo " });
        expect(status).toBe(200);
        expect(body.sender).toEqual({ ...ofConfig, sender: "Rayo", is_saved: true });
        expect((await call("GET", "senders")).body.default_sender).toBe("Rayo");

        await placeOrder(1);
        await call("POST", "test-sms", {
          message: "placed",
          language: "en",
          text: "Hello",
          to: CUSTOMER,
        });
        await getContainer()
          .resolve(Modules.NOTIFICATION)
          .createNotifications({
            to: CUSTOMER,
            channel: "sms",
            template: "own",
            content: { text: "Own" },
          });
        expect(sent().map((request) => request.body.fromLabel)).toEqual(["Rayo", "Rayo", "MyShop"]);

        expect((await call("DELETE", "settings/sender")).body.sender).toEqual(ofConfig);
        await placeOrder(1);
        expect(sent()[0]?.body.fromLabel).toBe("MyShop");
      });

      it("does not save a sender that it cannot send from, or cannot check", async () => {
        const unknown = await call("POST", "settings/sender", { sender: "Other" });
        expect(unknown.status).toBe(400);
        expect(unknown.body.message).toContain("not an active and confirmed sender id");
        expect((await call("POST", "settings/sender", { sender: " " })).status).toBe(400);

        api.answerPathWith("/v1/sender_ids", { status: 503, body: {} });
        const unchecked = await call("POST", "settings/sender", { sender: "Rayo" });
        expect(unchecked.status).toBe(400);
        expect(unchecked.body.message).toContain("does not answer now");
        expect((await senderOfSettings()).is_saved).toBe(false);
      });

      it("refuses a change that would stop a message that is on", async () => {
        await call("POST", "settings/messages/placed", { ...PLACED, to: "both" });
        const noTeam = await call("POST", "settings/general", { language: "en", team_numbers: [] });
        expect(noTeam).toMatchObject({
          status: 400,
          body: { message: expect.stringContaining("The message 'placed' is on and would stop.") },
        });
        const noText = await call("POST", "settings/general", {
          language: "nl",
          team_numbers: [TEAM],
        });
        expect(noText.body.message).toContain("needs a text in 'nl'");
        expect((await call("GET", "settings")).body.general.is_saved).toBe(false);
      });

      it.each([
        [{ text: { en: "{{order.name}}" } }, "The customer's text in 'en' has the unknown"],
        [{ text: { en: " " } }, "The customer's text in 'en' must be a text that is not empty."],
        [{ text: { el: "Γεια" } }, "The customer's text needs a text in 'en'"],
        [{ text: { en: "Hi", EN: "Hi" } }, "'EN' must be the code of a language"],
        [{ to: "team", team_text: "Hi [[there" }, "The team's text has a malformed optional part"],
        [{ text: { en: "a".repeat(1001) } }, "1000"],
        [{ to: "everybody" }, "to"],
        [{ sender: "Other" }, "sender"],
      ])("refuses to save %j", async (changes, reason) => {
        const { status, body } = await call("POST", "settings/messages/placed", {
          ...PLACED,
          ...changes,
        });
        expect(status).toBe(400);
        expect(body.message).toContain(reason);
        expect((await settingsOf("placed")).is_saved).toBe(false);
      });

      it("lets a message that is off keep a text that is not ready", async () => {
        const draft = { ...PLACED, enabled: false, text: { en: "" } };
        expect((await call("POST", "settings/messages/shipped", draft)).status).toBe(200);
        const on = await call("POST", "settings/messages/shipped", { ...draft, enabled: true });
        expect(on.status).toBe(400);
      });

      it("knows no other message", async () => {
        expect((await call("POST", "settings/messages/paid", PLACED)).status).toBe(404);
        expect((await call("DELETE", "settings/messages/paid")).status).toBe(404);
      });

      it("refuses a team number without a country code", async () => {
        const answer = await call("POST", "settings/general", {
          language: "en",
          team_numbers: ["6900000009"],
        });
        expect(answer.status).toBe(400);
        expect(answer.body.message).toContain("with + and the country code");
      });

      it("shows a text with example values and its cost", async () => {
        const { body } = await call("POST", "preview", {
          message: "shipped",
          language: "en",
          text: "{{customer.first_name}}: {{order.total}}[[ {{tracking.number}}]]",
          to: CUSTOMER,
        });
        expect(body).toEqual({
          text: "Alexandra: €123.45 1234567890",
          problem: null,
          cost: { characters: 48, parts: 1, credits: 1, encoding: "gsm" },
          cost_problem: null,
        });
        expect(api.requests.at(-1)?.body).toEqual({
          smsBody: "Alexandra: €123.45 1234567890",
          toMobileNumber: CUSTOMER,
        });
        expect(sent()).toEqual([]);
      });

      it("shows what is wrong with a text, without asking for its cost", async () => {
        const { status, body } = await call("POST", "preview", {
          message: "placed",
          language: "en",
          text: "{{tracking.number}}",
        });
        expect(status).toBe(200);
        expect(body.problem).toContain("The text has the unknown placeholder {{tracking.number}}.");
        expect(api.requests).toEqual([]);
      });

      it("still shows the text when Rayo SMS does not know the cost", async () => {
        const warn = vi.spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "warn");
        const text = { message: "placed", language: "en", text: "Hello", to: CUSTOMER };
        api.answerPathWith("/v1/preview_sms", { status: 500, body: {} });
        expect((await call("POST", "preview", text)).body).toEqual({
          text: "Hello",
          problem: null,
          cost: null,
          cost_problem: "Rayo SMS did not answer.",
        });
        api.answerPathWith("/v1/preview_sms", {
          status: 422,
          body: { error: "Recipient is invalid" },
        });
        expect((await call("POST", "preview", text)).body.cost_problem).toBe(
          "Rayo SMS answered: Recipient is invalid",
        );
        expect(JSON.stringify(warn.mock.calls)).not.toMatch(/69000000|Hello/);
      });

      it("sends a test SMS with example values, saved or not", async () => {
        const { status, body } = await call("POST", "test-sms", {
          message: "placed",
          language: "el",
          text: "Παραγγελία {{order.display_id}}",
          to: "+30 690 000 0001",
        });
        expect({ status, body }).toEqual({ status: 200, body: { simulated: false } });
        expect(sent()).toHaveLength(1);
        expect(sent()[0]?.body).toMatchObject({
          smsBody: "Παραγγελία 1234",
          toMobileNumber: CUSTOMER,
        });
        expect((await settingsOf("placed")).is_saved).toBe(false);
        expect((await call("GET", "messages")).body.count).toBe(1);
      });

      it("says why a test SMS was not sent, once and without the number", async () => {
        api.answerWith({ status: 402, body: { error: "Not enough credits" } });
        const test = { message: "placed", language: "en", text: "Hello", to: CUSTOMER };
        const failed = await call("POST", "test-sms", test);
        expect(failed.status).toBe(400);
        expect(failed.body.message).toContain("Not enough credits");
        expect(failed.body.message).not.toMatch(/noti_|69000000/);
        expect(sent()).toHaveLength(1);

        for (const to of ["6900000001", `${CUSTOMER},${TEAM}`, ""]) {
          expect((await call("POST", "test-sms", { ...test, to })).status).toBe(400);
        }
        expect(sent()).toHaveLength(1);
      });

      it("sends nothing else from the admin, unless medusa-config.ts turns it on", async () => {
        expect((await call("GET", "sending")).body.enabled).toBe(false);
        const { status, body } = await call("POST", "messages", { to: CUSTOMER, text: "Hello" });
        expect(status).toBe(400);
        expect(body.message).toContain("'sendFromAdmin'");
        expect(api.requests).toHaveLength(0);
      });

      it("tells the log which settings of medusa-config.ts are not used", async () => {
        const warn = vi.spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "warn");
        const run = () =>
          getContainer()
            .resolve(Modules.WORKFLOW_ENGINE)
            .run("job-rayo-sms-log-order-message-costs", { input: {} });
        await run();
        expect(warn).not.toHaveBeenCalled();

        await call("POST", "settings/messages/placed", PLACED);
        await call("POST", "settings/messages/shipped", PLACED);
        await run();
        // "shipped" is not in medusa-config.ts, so nothing of it is replaced.
        expect(warn).toHaveBeenCalledWith(
          "Rayo SMS: 'orderMessages' in medusa-config.ts is not used for placed, " +
            "because it was saved on the settings page in the admin.",
        );
      });

      it("is only for admin users", async () => {
        auth = { username: "nobody", password: "" };
        for (const [method, path] of [
          ["GET", "settings"],
          ["GET", "senders"],
          ["POST", "settings/sender"],
          ["POST", "settings/general"],
          ["DELETE", "settings/messages/placed"],
          ["POST", "preview"],
          ["POST", "test-sms"],
        ] as const) {
          expect((await call(method, path, method === "POST" ? {} : undefined)).status).toBe(401);
        }
      });
    });
  },
});
