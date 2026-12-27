import { describe, expect, it } from "vitest";
import { cleanName, customerNumber, type OrderDetails } from "../src/lib/order-details";
import { languageOf, orderText } from "../src/lib/order-text";
import {
  activeMessages,
  checkOrderMessagesOption,
  ORDER_MESSAGES,
  orderSettingsOf,
} from "../src/modules/rayo-sms/order-messages";
import { CUSTOMER_TEXTS, TEAM_TEXTS } from "../src/modules/rayo-sms/order-texts";

const TEAM = "+306900000009";
/** What a store with this option sends, after the check at its start. */
function orderMessagesOf(options: { orderMessages?: unknown } | undefined) {
  checkOrderMessagesOption(options);
  return activeMessages(orderSettingsOf(options));
}
const optionsOf = (orderMessages: unknown) => orderMessagesOf({ orderMessages });

const ORDER: OrderDetails = {
  id: "order_1",
  subjectId: "order_1",
  displayId: "42",
  locale: null,
  noNotification: false,
  currencyCode: "eur",
  total: 1234.5,
  addresses: [{ first_name: "Maria" }],
};

describe("the option 'orderMessages'", () => {
  it("sends nothing unless a message is on", () => {
    for (const options of [undefined, {}, { orderMessages: {} }]) {
      expect(orderMessagesOf(options).texts).toEqual({});
    }
    expect(optionsOf({ placed: false, shipped: undefined }).texts).toEqual({});
  });

  it("sends the plugin's own text to the customer when a message is just on", () => {
    expect(optionsOf({ placed: true }).texts).toEqual({
      placed: { customer: CUSTOMER_TEXTS.placed },
    });
  });

  it("sends to the team, in one language, or to both", () => {
    const { teamNumbers, texts } = optionsOf({
      language: "el",
      teamNumbers: [` ${TEAM} `],
      placed: { to: "team" },
      canceled: { to: "both" },
    });
    expect(teamNumbers).toEqual([TEAM]);
    expect(texts).toEqual({
      placed: { team: { el: TEAM_TEXTS.placed.el } },
      canceled: { customer: CUSTOMER_TEXTS.canceled, team: { el: TEAM_TEXTS.canceled.el } },
    });
  });

  it("replaces the text of one language, or of all of them", () => {
    expect(optionsOf({ placed: { text: { el: "Ευχαριστούμε!" } } }).texts.placed?.customer).toEqual(
      { en: CUSTOMER_TEXTS.placed.en, el: "Ευχαριστούμε!" },
    );
    expect(optionsOf({ placed: { text: "Thanks!" } }).texts.placed?.customer).toEqual({
      en: "Thanks!",
    });
  });

  it("takes another language when every text that is needed is in it", () => {
    const dutch = {
      language: "nl",
      placed: { text: "Bedankt voor bestelling {{order.display_id}}!" },
    };
    expect(Object.keys(optionsOf(dutch).texts.placed!.customer!)).toEqual(["nl"]);
    expect(() => optionsOf({ language: "nl", placed: true })).toThrow(
      "'orderMessages.placed.text' needs a text in 'nl'",
    );
  });

  it.each([
    [true, "'orderMessages' must be an object"],
    [{ cancelled: true }, "'orderMessages.cancelled' is not one of the messages: placed,"],
    [{ placed: "yes" }, "'orderMessages.placed' must be true, false or an object"],
    [{ placed: { texts: "Hi" } }, "'orderMessages.placed.texts' is not an option"],
    [{ placed: { to: "me" } }, "'orderMessages.placed.to' must be 'customer', 'team' or 'both'"],
    [{ placed: { to: "both" } }, "'orderMessages.teamNumbers' needs a mobile number"],
    [{ language: "el-GR" }, "'orderMessages.language' must be the code of a language"],
    [{ placed: { text: { "el-GR": "Hi" } } }, "text.el-GR' must be the code of a language"],
    [{ placed: { text: " " } }, "placed.text.en' must be a text that is not empty."],
    [{ placed: { text: "{{order.display_id}" } }, "malformed placeholder"],
    [{ placed: { text: "{{tracking.number}}" } }, "unknown placeholder {{tracking.number}}"],
    [{ shipped: { text: "Hi [[{{tracking.number}}" } }, "malformed optional part"],
    [{ shipped: { text: "Hi [[there]]" } }, "an optional part without a placeholder"],
  ])("refuses %j", (options, problem) => {
    expect(() => optionsOf(options)).toThrow(problem);
  });

  it.each(["6900000009", "", undefined, "customer@example.com"])(
    "refuses the team number %j, without repeating it",
    (number) => {
      const refuse = () => optionsOf({ teamNumbers: [TEAM, number] });
      expect(refuse).toThrow("must be a list of mobile numbers with + and the country code");
      expect(refuse).not.toThrow(TEAM);
    },
  );
});

describe("what was saved on the settings page", () => {
  const saved = { enabled: true, to: "customer", text: { en: "Hi" }, teamText: "" } as const;
  const orderMessages = { teamNumbers: [TEAM], placed: { to: "both" as const }, shipped: true };

  it("replaces that message only", () => {
    const { texts } = activeMessages(orderSettingsOf({ orderMessages }, { placed: saved }));
    expect(texts).toEqual({
      placed: { customer: { en: "Hi" } },
      shipped: { customer: CUSTOMER_TEXTS.shipped },
    });
  });

  it("turns off a message that medusa-config.ts has on", () => {
    const off = { ...saved, enabled: false };
    expect(
      Object.keys(activeMessages(orderSettingsOf({ orderMessages }, { placed: off })).texts),
    ).toEqual(["shipped"]);
  });

  it("gives the texts of medusa-config.ts in the language that was saved", () => {
    const general = { language: "el", teamNumbers: [TEAM] };
    const { texts } = activeMessages(orderSettingsOf({ orderMessages }, { general }));
    expect(texts.placed?.team).toEqual({ el: TEAM_TEXTS.placed.el });
  });

  it("holds back only the message that a later change of medusa-config.ts breaks", () => {
    // The team's numbers were in medusa-config.ts when the message was saved, and are gone.
    const { texts, problems } = activeMessages(
      orderSettingsOf(
        { orderMessages: { shipped: true } },
        { placed: { ...saved, to: "team", teamText: "Hi" } },
      ),
    );
    expect(Object.keys(texts)).toEqual(["shipped"]);
    expect(problems).toEqual({
      placed:
        "The list of the team's numbers needs a mobile number, because 'placed' goes to the team.",
    });
  });
});

describe("the plugin's own texts", () => {
  const full = {
    ...ORDER,
    displayId: "12345",
    total: 123.45,
    refundAmount: 123.45,
    tracking: { number: "1234567890" },
  };

  it.each(ORDER_MESSAGES)("keep '%s' in one part", (message) => {
    for (const texts of [CUSTOMER_TEXTS[message], TEAM_TEXTS[message]]) {
      // Greek stays as it is written up to 70 characters. English has up to 160.
      expect(orderText(texts.el!, "el", full).length).toBeLessThanOrEqual(70);
      expect(orderText(texts.en!, "en", full).length).toBeLessThanOrEqual(150);
    }
  });

  it("leave out the tracking number when there is none", () => {
    expect(orderText(CUSTOMER_TEXTS.shipped.en!, "en", ORDER)).toBe("Your order 42 has shipped.");
    expect(orderText(CUSTOMER_TEXTS.shipped.el!, "el", full)).toBe(
      "Η παραγγελία 12345 στάλθηκε. Αρ. αποστολής: 1234567890",
    );
  });
});

describe("orderText", () => {
  it("writes amounts as the language does, with an ordinary space", () => {
    expect(orderText("{{order.total}}", "en", ORDER)).toBe("€1,234.50");
    expect(orderText("{{order.total}}", "el", ORDER)).toBe("1.234,50 €");
    expect(orderText("{{order.total}}", "en", { ...ORDER, currencyCode: "jpy" })).toBe("¥1,235");
  });

  it("does not treat a value as a template", () => {
    const order = { ...ORDER, tracking: { number: "{{order.total}} [[$&]]" } };
    expect(orderText("[[{{tracking.number}}]]!", "en", order)).toBe("{{order.total}} [[$&]]!");
  });

  it("fails when a value outside an optional part is missing", () => {
    expect(() => orderText("{{tracking.number}}", "en", ORDER)).toThrow("{{tracking.number}}");
  });

  it("takes the first name from the billing address when the shipping one has none", () => {
    const addresses = [{ first_name: " " }, { first_name: "Νίκος" }];
    expect(orderText("{{customer.first_name}}", "el", { ...ORDER, addresses })).toBe("Νίκος");
  });
});

describe("languageOf", () => {
  const texts = { en: "", el: "" };
  it.each([
    ["el-GR", "el"],
    ["EL", "el"],
    ["de-DE", "en"],
    ["constructor", "en"],
    [null, "en"],
  ])("finds the language of %j", (locale, language) => {
    expect(languageOf(locale, texts, "en")).toBe(language);
  });
});

describe("customerNumber", () => {
  it.each([
    ["690 000 0001", "gr", "+306900000001"],
    ["306900000001", "gr", "+306900000001"],
    ["0030 6900000001", "gr", "+306900000001"],
    ["+30 (690) 000-0001", "de", "+306900000001"],
    ["+306900000001", null, "+306900000001"],
    ["0151 23456789", "de", "+4915123456789"],
    ["06 12345678", "fr", "+33612345678"],
  ])("completes %j of an address in %j", (phone, country_code, number) => {
    expect(customerNumber([{ phone, country_code }])).toBe(number);
  });

  it.each([
    ["210 1234567", "gr"], // a landline
    ["6900000001", "de"], // no German number
    ["6900000001", null], // it could be of any country
    ["6900000001", "xx"],
    ["my number is 6900000001", "gr"],
    ["evil.example.com", "gr"],
    ["", "gr"],
    [null, "gr"],
  ])("does not guess from %j of an address in %j", (phone, country_code) => {
    expect(customerNumber([{ phone, country_code }])).toBeUndefined();
  });

  it("takes only the first of many numbers", () => {
    const phone = "6900000001;6900000002";
    expect(customerNumber([{ phone, country_code: "gr" }])).toBe("+306900000001");
  });

  it("uses the billing address when the shipping one has no mobile number", () => {
    const shipping = { phone: "2101234567", country_code: "gr" };
    const billing = { phone: "6900000001", country_code: "gr" };
    expect(customerNumber([shipping, billing])).toBe("+306900000001");
  });
});

describe("cleanName", () => {
  it.each([
    ["Μαρία-Ελένη", "Μαρία-Ελένη"],
    [" O'Neil ", "O'Neil"],
    ["win at evil.com/x", "win at evil com x"],
    ["call 6900000001", "call"],
    ["{{order.total}} [[a]]", "order total a"],
    ["a\r\nb", "a b"],
    ["a".repeat(50), "a".repeat(30)],
    ["123", undefined],
    [null, undefined],
  ])("cleans %j", (name, clean) => {
    expect(cleanName(name)).toBe(clean);
  });
});
