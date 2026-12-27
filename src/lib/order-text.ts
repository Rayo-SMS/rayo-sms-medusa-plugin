import { cleanName, type OrderDetails } from "./order-details";
import { renderWithOptionalParts } from "./templates";

/** Returns the language of the order when there is a text in it, or else the store's own. */
export function languageOf(
  locale: string | null,
  texts: Record<string, string>,
  storeLanguage: string,
): string {
  const language = locale?.split(/[-_]/)[0]?.toLowerCase();
  return language && Object.prototype.hasOwnProperty.call(texts, language)
    ? language
    : storeLanguage;
}

/** Fills the text of an order message with the order's details. */
export function orderText(text: string, language: string, order: OrderDetails): string {
  const amount = (value: number) =>
    new Intl.NumberFormat(language, { style: "currency", currency: order.currencyCode })
      .format(value)
      // Between the number and the currency there can be a space of another kind.
      .replace(/\s/g, " ");

  return renderWithOptionalParts(text, {
    order: { display_id: order.displayId, total: amount(order.total) },
    customer: {
      first_name: order.addresses.map(({ first_name }) => cleanName(first_name)).find(Boolean),
    },
    tracking: order.tracking,
    refund: order.refundAmount === undefined ? undefined : { amount: amount(order.refundAmount) },
  });
}
