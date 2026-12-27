import { MedusaError } from "@medusajs/framework/utils";
import { optionalPartsProblem, placeholdersOf, templatesProblem } from "../../lib/templates";
import { CUSTOMER_TEXTS, TEAM_TEXTS } from "./order-texts";

/** The order messages, by the name of their option. */
export const ORDER_MESSAGES = ["placed", "shipped", "delivered", "canceled", "refunded"] as const;
export type OrderMessage = (typeof ORDER_MESSAGES)[number];

export type Audience = "customer" | "team";

/** One text for every language, or texts by language, such as `{ en: "...", el: "..." }`. */
export type OrderMessageText = string | Record<string, string>;

export interface OrderMessageOptions {
  /** Who gets the message. Defaults to `"customer"`. */
  to?: Audience | "both";
  /** The customer's text, instead of the plugin's own. */
  text?: OrderMessageText;
  /** The team's text, instead of the plugin's own. */
  teamText?: OrderMessageText;
}

/** The `orderMessages` option. A message that is not in it is off. */
export type OrderMessagesOptions = {
  /** The language of the team's messages, and of orders without one of the texts' languages. Defaults to `"en"`. */
  language?: string;
  /** The mobile numbers of the store's team, with `+` and the country code. */
  teamNumbers?: string[];
} & { [message in OrderMessage]?: boolean | OrderMessageOptions };

/** What the option comes down to: for each message that is on, its texts by audience and language. */
export interface OrderMessages {
  language: string;
  teamNumbers: string[];
  texts: Partial<Record<OrderMessage, Partial<Record<Audience, Record<string, string>>>>>;
}

const COMMON_PLACEHOLDERS = ["order.display_id", "order.total", "customer.first_name"];
const TRACKING_PLACEHOLDERS = ["tracking.number", "tracking.url"];

/** What each text can show. */
const PLACEHOLDERS: Record<OrderMessage, string[]> = {
  placed: COMMON_PLACEHOLDERS,
  shipped: [...COMMON_PLACEHOLDERS, ...TRACKING_PLACEHOLDERS],
  delivered: [...COMMON_PLACEHOLDERS, ...TRACKING_PLACEHOLDERS],
  canceled: COMMON_PLACEHOLDERS,
  refunded: [...COMMON_PLACEHOLDERS, "refund.amount"],
};

const LANGUAGE = /^[a-z]{2,3}$/;
const TEAM_NUMBER = /^\+[1-9][\d\s().\-/]{6,}$/;

/** Checks the `orderMessages` option and completes it with the plugin's own texts. */
export function orderMessagesOf(options: { orderMessages?: unknown } | undefined): OrderMessages {
  const {
    language = "en",
    teamNumbers = [],
    ...messages
  } = objectOf(options?.orderMessages ?? {}, "");

  if (typeof language !== "string" || !LANGUAGE.test(language)) {
    throw invalid(".language", "must be the code of a language, such as 'en'");
  }
  // The number stays out of the message, because it goes to the log.
  if (!isTextList(teamNumbers) || !teamNumbers.every((number) => TEAM_NUMBER.test(number.trim()))) {
    throw invalid(".teamNumbers", "must be a list of mobile numbers with + and the country code");
  }

  const result: OrderMessages = {
    language,
    teamNumbers: teamNumbers.map((number) => number.trim()),
    texts: {},
  };
  for (const [message, value] of Object.entries(messages)) {
    const name = `.${message}`;
    if (!isOrderMessage(message)) {
      throw invalid(name, `is not one of the messages: ${ORDER_MESSAGES.join(", ")}`);
    }
    if (value === false || value === undefined) continue;

    const {
      to = "customer",
      text,
      teamText,
      ...others
    } = objectOf(value === true ? {} : value, name);
    if (Object.keys(others).length > 0) {
      throw invalid(`${name}.${Object.keys(others)[0]}`, "is not an option");
    }
    if (to !== "customer" && to !== "team" && to !== "both") {
      throw invalid(`${name}.to`, "must be 'customer', 'team' or 'both'");
    }
    if (to !== "customer" && teamNumbers.length === 0) {
      throw invalid(".teamNumbers", `needs a mobile number, because '${message}' goes to the team`);
    }

    const texts = (own: Record<string, string>, given: unknown, option: string) =>
      textsOf(own, given, language, PLACEHOLDERS[message], `${name}.${option}`);
    result.texts[message] = {};
    if (to !== "team") {
      result.texts[message].customer = texts(CUSTOMER_TEXTS[message], text, "text");
    }
    if (to !== "customer") {
      // The team has one language.
      const team = texts(TEAM_TEXTS[message], teamText, "teamText")[language]!;
      result.texts[message].team = { [language]: team };
    }
  }
  return result;
}

function textsOf(
  own: Record<string, string>,
  given: unknown,
  language: string,
  known: string[],
  name: string,
): Record<string, string> {
  // One text is for every order, whatever its language is.
  const texts =
    given === undefined
      ? own
      : typeof given === "string"
        ? { [language]: given }
        : { ...own, ...(objectOf(given, name) as Record<string, string>) };

  const problem = templatesProblem(texts);
  if (problem) throw invalid(name, `is wrong: ${problem.replace(/\.$/, "")}`);
  for (const [code, text] of Object.entries(texts)) {
    if (!LANGUAGE.test(code)) throw invalid(`${name}.${code}`, "is not the code of a language");
    const partsProblem = optionalPartsProblem(text);
    if (partsProblem) throw invalid(name, partsProblem);
    const unknown = placeholdersOf(text).find((placeholder) => !known.includes(placeholder));
    if (unknown) {
      throw invalid(
        name,
        `has the unknown placeholder {{${unknown}}}. It can have: ${known.join(", ")}`,
      );
    }
  }
  if (!Object.prototype.hasOwnProperty.call(texts, language)) {
    throw invalid(name, `needs a text in '${language}', the language of the option 'language'`);
  }
  return texts;
}

function isOrderMessage(name: string): name is OrderMessage {
  return (ORDER_MESSAGES as readonly string[]).includes(name);
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function objectOf(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalid(name, name ? "must be true, false or an object" : "must be an object");
  }
  return value as Record<string, unknown>;
}

function invalid(name: string, problem: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.INVALID_DATA,
    `Rayo SMS: the option 'orderMessages${name}' ${problem}.`,
  );
}
