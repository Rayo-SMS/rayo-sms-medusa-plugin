import { MedusaError } from "@medusajs/framework/utils";
import {
  languageProblem,
  type OrderMessage,
  textProblem,
} from "../modules/rayo-sms/order-messages";
import { EXAMPLE_ORDER } from "./example-order";
import { orderText } from "./order-text";

/**
 * Fills a text that an admin is writing with example values.
 *
 * @throws {MedusaError} If something is wrong with the text, in words for the admin.
 */
export function exampleText(message: OrderMessage, language: string, text: string): string {
  const wrongLanguage = languageProblem(language);
  const problem = wrongLanguage ?? textProblem(message, text);
  if (problem) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${wrongLanguage ? "The language" : "The text"} ${problem}.`,
    );
  }
  return orderText(text, language, EXAMPLE_ORDER);
}
