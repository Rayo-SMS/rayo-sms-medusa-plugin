import { MedusaError } from "@medusajs/framework/utils";
import { hasMalformedPlaceholder, optionalPartsProblem, placeholdersOf } from "../../lib/templates";
import { CUSTOMER_TEXTS, TEAM_TEXTS } from "./order-texts";

/** The order messages, by the name of their option. */
export const ORDER_MESSAGES = ["placed", "shipped", "delivered", "canceled", "refunded"] as const;
export type OrderMessage = (typeof ORDER_MESSAGES)[number];

export type Audience = "customer" | "team";
export const RECIPIENTS = ["customer", "team", "both"] as const;
export type Recipients = (typeof RECIPIENTS)[number];

/** One text for every language, or texts by language, such as `{ en: "...", el: "..." }`. */
export type OrderMessageText = string | Record<string, string>;

export interface OrderMessageOptions {
  /** Who gets the message. Defaults to `"customer"`. */
  to?: Recipients;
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

/** The settings of one message, complete: nothing is filled in from elsewhere. */
export interface MessageSettings {
  enabled: boolean;
  to: Recipients;
  /** The customer's texts, by language. */
  text: Record<string, string>;
  /** The team's text, in the store's language. */
  teamText: string;
}

/** The settings that all the messages share. */
export interface GeneralSettings {
  language: string;
  teamNumbers: string[];
}

/** What was saved on the settings page. What is not here comes from `medusa-config.ts`. */
export type SavedSettings = { general?: GeneralSettings } & {
  [message in OrderMessage]?: MessageSettings;
};

export interface OrderSettings {
  general: GeneralSettings;
  messages: Record<OrderMessage, MessageSettings>;
}

/** What to send: for each message that is on, its texts by audience and language. */
export interface OrderMessages extends GeneralSettings {
  texts: Partial<Record<OrderMessage, Partial<Record<Audience, Record<string, string>>>>>;
  /** Why a message that is on cannot be sent. */
  problems: Partial<Record<OrderMessage, string>>;
}

export interface Problem {
  field: string;
  problem: string;
}

const COMMON_PLACEHOLDERS = ["order.display_id", "order.total", "customer.first_name"];
const TRACKING_PLACEHOLDERS = ["tracking.number", "tracking.url"];

/** What each text can show. */
export const PLACEHOLDERS: Record<OrderMessage, string[]> = {
  placed: COMMON_PLACEHOLDERS,
  shipped: [...COMMON_PLACEHOLDERS, ...TRACKING_PLACEHOLDERS],
  delivered: [...COMMON_PLACEHOLDERS, ...TRACKING_PLACEHOLDERS],
  canceled: COMMON_PLACEHOLDERS,
  refunded: [...COMMON_PLACEHOLDERS, "refund.amount"],
};

const LANGUAGE = /^[a-z]{2,3}$/;
const FULL_NUMBER = /^\+[1-9][\d\s().\-/]{6,}$/;

/** Whether it is a mobile number with `+` and the country code, as an admin types it. */
export function isFullNumber(number: unknown): number is string {
  return typeof number === "string" && FULL_NUMBER.test(number.trim());
}

export function isOrderMessage(name: string): name is OrderMessage {
  return (ORDER_MESSAGES as readonly string[]).includes(name);
}

/** Puts what was saved on the settings page over what `medusa-config.ts` has. */
export function orderSettingsOf(
  options: { orderMessages?: unknown } | undefined,
  saved: SavedSettings = {},
): OrderSettings {
  const { language, teamNumbers, ...messages } = objectOf(options?.orderMessages ?? {}, "");
  const general = saved.general ?? {
    language: (language ?? "en") as string,
    teamNumbers: ((teamNumbers ?? []) as string[]).map((number) => number.trim()),
  };
  return {
    general,
    messages: Object.fromEntries(
      ORDER_MESSAGES.map((message) => [
        message,
        saved[message] ?? messageSettingsOf(message, messages[message], general.language),
      ]),
    ) as OrderSettings["messages"],
  };
}

/** Returns the messages that are on and can be sent. */
export function activeMessages({ general, messages }: OrderSettings): OrderMessages {
  const active: OrderMessages = { ...general, texts: {}, problems: {} };
  for (const message of ORDER_MESSAGES) {
    const { enabled, to, text, teamText } = messages[message];
    if (!enabled) continue;
    const problem = messageProblem(message, messages[message], general);
    if (problem) {
      active.problems[message] = describe(problem);
      continue;
    }
    active.texts[message] = {
      ...(to !== "team" && { customer: text }),
      ...(to !== "customer" && { team: { [general.language]: teamText } }),
    };
  }
  return active;
}

/** Checks the `orderMessages` option, so that a wrong one stops the store. */
export function checkOrderMessagesOption(options: { orderMessages?: unknown } | undefined): void {
  const { language, teamNumbers, ...messages } = objectOf(options?.orderMessages ?? {}, "");
  const wrong = generalProblem({
    language: language ?? "en",
    teamNumbers: teamNumbers ?? [],
  } as GeneralSettings);
  if (wrong) throw invalid(`.${wrong.field}`, wrong.problem);

  for (const [message, value] of Object.entries(messages)) {
    if (!isOrderMessage(message)) {
      throw invalid(`.${message}`, `is not one of the messages: ${ORDER_MESSAGES.join(", ")}`);
    }
    if (!value) continue;
    const { to, text, teamText, ...others } = objectOf(value === true ? {} : value, `.${message}`);
    if (Object.keys(others).length > 0) {
      throw invalid(`.${message}.${Object.keys(others)[0]}`, "is not an option");
    }
    for (const [name, texts] of Object.entries({ text, teamText })) {
      if (texts === undefined || typeof texts === "string") continue;
      for (const [code, one] of Object.entries(objectOf(texts, `.${message}.${name}`))) {
        const problem = languageProblem(code) ?? textProblem(message, one);
        if (problem) throw invalid(`.${message}.${name}.${code}`, problem);
      }
    }
    const { general, messages: settings } = orderSettingsOf(options);
    const problem = messageProblem(
      message,
      { ...settings[message], to: to as Recipients },
      general,
    );
    if (problem) {
      const isGeneral = problem.field === "teamNumbers";
      throw invalid(`${isGeneral ? "" : `.${message}`}.${problem.field}`, problem.problem);
    }
  }
}

/** Returns what is wrong with the shared settings, or `undefined` when they are fine. */
export function generalProblem({ language, teamNumbers }: GeneralSettings): Problem | undefined {
  const problem = languageProblem(language);
  if (problem) return { field: "language", problem };
  // The number stays out of the problem, because it goes to the log.
  if (!Array.isArray(teamNumbers) || !teamNumbers.every(isFullNumber)) {
    return {
      field: "teamNumbers",
      problem: "must be a list of mobile numbers with + and the country code",
    };
  }
  return undefined;
}

/** Returns why a message that is on cannot be sent, or `undefined` when it can. */
export function messageProblem(
  message: OrderMessage,
  { to = "customer", text, teamText }: Omit<MessageSettings, "enabled">,
  { language, teamNumbers }: GeneralSettings,
): Problem | undefined {
  if (!RECIPIENTS.includes(to)) {
    return { field: "to", problem: "must be 'customer', 'team' or 'both'" };
  }
  if (to !== "team") {
    for (const [code, one] of Object.entries(text)) {
      const problem = languageProblem(code) ?? textProblem(message, one);
      if (problem) return { field: `text.${code}`, problem };
    }
    if (!Object.prototype.hasOwnProperty.call(text, language)) {
      return { field: "text", problem: `needs a text in '${language}', the language of the store` };
    }
  }
  if (to !== "customer") {
    if (teamNumbers.length === 0) {
      return {
        field: "teamNumbers",
        problem: `needs a mobile number, because '${message}' goes to the team`,
      };
    }
    const problem = textProblem(message, teamText);
    if (problem) return { field: "teamText", problem };
  }
  return undefined;
}

/** Returns what is wrong with one text of a message, or `undefined` when it is fine. */
export function textProblem(message: OrderMessage, text: unknown): string | undefined {
  if (typeof text !== "string" || text.trim() === "") return "must be a text that is not empty";
  if (hasMalformedPlaceholder(text)) {
    return "has a malformed placeholder. Write them as {{order.display_id}}";
  }
  const known = PLACEHOLDERS[message];
  const unknown = placeholdersOf(text).find((placeholder) => !known.includes(placeholder));
  if (unknown) {
    return `has the unknown placeholder {{${unknown}}}. It can have: ${known.join(", ")}`;
  }
  return optionalPartsProblem(text);
}

export function languageProblem(code: unknown): string | undefined {
  return typeof code === "string" && LANGUAGE.test(code)
    ? undefined
    : "must be the code of a language, such as 'en'";
}

/** Writes a problem for the people who use the settings page. */
export function describe({ field, problem }: Problem): string {
  const [name, code] = field.split(".");
  const names: Record<string, string> = {
    text: code ? `The customer's text in '${code}'` : "The customer's text",
    teamText: "The team's text",
    teamNumbers: "The list of the team's numbers",
    language: "The language of the store",
    to: "The choice of who gets it",
  };
  return `${names[name!]} ${problem}.`;
}

/** Completes a message of `medusa-config.ts` with the plugin's own texts. */
function messageSettingsOf(
  message: OrderMessage,
  option: unknown,
  language: string,
): MessageSettings {
  const { to, text, teamText } = (
    typeof option === "object" && option !== null ? option : {}
  ) as OrderMessageOptions;
  // One text is for every order, whatever its language is.
  const textsOf = (own: Record<string, string>, given: OrderMessageText | undefined) =>
    typeof given === "string" ? { [language]: given } : { ...own, ...given };
  return {
    enabled: !!option,
    to: to ?? "customer",
    text: textsOf(CUSTOMER_TEXTS[message], text),
    teamText: textsOf(TEAM_TEXTS[message], teamText)[language] ?? "",
  };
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
