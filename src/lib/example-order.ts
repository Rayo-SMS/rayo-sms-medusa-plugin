import type { OrderDetails } from "./order-details";

/** Values of an ordinary length, for a text that is shown or measured without an order. */
export const EXAMPLE_ORDER: OrderDetails = {
  id: "example",
  subjectId: "example",
  displayId: "1234",
  locale: null,
  noNotification: false,
  currencyCode: "eur",
  total: 123.45,
  addresses: [{ first_name: "Alexandra" }],
  tracking: { number: "1234567890", url: "https://example.com/track/1234567890" },
  refundAmount: 123.45,
};
