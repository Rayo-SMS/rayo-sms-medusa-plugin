import type { MedusaContainer } from "@medusajs/framework/types";
import { BigNumber, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/mobile";
import type { OrderMessage } from "../modules/rayo-sms/order-messages";

type Amount = number | string | { numeric?: number } | null | undefined;

interface Address {
  first_name?: string | null;
  phone?: string | null;
  country_code?: string | null;
}

/** What an order message needs to know. */
export interface OrderDetails {
  id: string;
  /** What the message is about: the order, one of its fulfillments, or one of its refunds. */
  subjectId: string;
  displayId: string;
  locale: string | null;
  /** Whether the store's staff chose not to notify the customer. */
  noNotification: boolean;
  currencyCode: string;
  total: number;
  addresses: Address[];
  tracking?: { number?: string; url?: string };
  refundAmount?: number;
}

/**
 * Finds the order of an event.
 *
 * @param id The event's `id`: of the order, of the fulfillment for `shipped` and `delivered`, or of
 *   the payment for `refunded`.
 * @returns `undefined` when it belongs to no order.
 */
export async function orderDetails(
  container: MedusaContainer,
  message: OrderMessage,
  id: string,
): Promise<OrderDetails | undefined> {
  if (message === "placed" || message === "canceled") return orderById(container, id);
  if (message === "refunded") {
    const payment = await findOne(container, "payment", id, [
      "refunds.id",
      "refunds.amount",
      "refunds.created_at",
      "payment_collection.order.id",
    ]);
    // The event does not say which refund it is about, and comes right after the refund.
    const refund = [...(payment?.refunds ?? [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )[0];
    const order = refund && (await orderById(container, payment.payment_collection?.order?.id));
    return order && { ...order, subjectId: refund.id, refundAmount: numberOf(refund.amount) };
  }

  const fulfillment = await findOne(container, "fulfillment", id, [
    "labels.tracking_number",
    "labels.tracking_url",
    "order.id",
  ]);
  const order = await orderById(container, fulfillment?.order?.id);
  if (!order) return undefined;
  const labels: { tracking_number?: string; tracking_url?: string }[] = fulfillment.labels ?? [];
  return {
    ...order,
    subjectId: id,
    tracking: {
      number: labels.map((label) => label.tracking_number?.trim()).find(Boolean),
      // Some stores fill the address with a "#".
      url: labels
        .map((label) => label.tracking_url?.trim())
        .find((url) => /^https?:/i.test(url ?? "")),
    },
  };
}

async function orderById(
  container: MedusaContainer,
  id: string | undefined,
): Promise<OrderDetails | undefined> {
  const order =
    id &&
    (await findOne(container, "order", id, [
      "id",
      "display_id",
      "custom_display_id",
      "locale",
      "no_notification",
      "currency_code",
      "total",
      ...["shipping_address", "billing_address"].flatMap((address) => [
        `${address}.first_name`,
        `${address}.phone`,
        `${address}.country_code`,
      ]),
    ]));
  if (!order) return undefined;
  return {
    id: order.id,
    subjectId: order.id,
    displayId: String(order.custom_display_id || order.display_id),
    locale: order.locale ?? null,
    noNotification: !!order.no_notification,
    currencyCode: order.currency_code,
    total: numberOf(order.total),
    addresses: [order.shipping_address, order.billing_address].filter(Boolean),
  };
}

/** Returns the mobile number of an order's customer, `undefined` when it has none. */
export async function orderRecipient(
  container: MedusaContainer,
  id: string,
): Promise<string | undefined> {
  const order = await orderById(container, id);
  return order && customerNumber(order.addresses);
}

/**
 * Returns a customer's mobile number: their own, or else that of their addresses, the default ones
 * first. A number without a country code is read as one of the first address's country.
 */
export async function customerRecipient(
  container: MedusaContainer,
  id: string,
): Promise<string | undefined> {
  const customer = await findOne(container, "customer", id, [
    "phone",
    "addresses.phone",
    "addresses.country_code",
    "addresses.is_default_shipping",
    "addresses.is_default_billing",
  ]);
  if (!customer) return undefined;
  const rank = (address: any) =>
    address.is_default_shipping ? 0 : address.is_default_billing ? 1 : 2;
  const addresses = [...(customer.addresses ?? [])].sort((a, b) => rank(a) - rank(b));
  const country_code = addresses.find((address) => address.country_code)?.country_code;
  return customerNumber([{ phone: customer.phone, country_code }, ...addresses]);
}

/** Its result is not typed, because the fields come from several modules. */
async function findOne(
  container: MedusaContainer,
  entity: string,
  id: string,
  fields: string[],
): Promise<any> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity, fields, filters: { id } });
  return data[0];
}

function numberOf(amount: Amount): number {
  return new BigNumber((amount ?? 0) as number).numeric;
}

/**
 * Returns the customer's mobile number with `+` and the country code, from the shipping address or
 * else from the billing one, or `undefined` when neither has one.
 *
 * Shoppers often leave out the country code. Rayo SMS would then take the number for one of the
 * account's country, and it could be somebody else's, so the country comes from the address.
 */
export function customerNumber(addresses: Address[]): string | undefined {
  for (const { phone, country_code } of addresses) {
    if (!phone) continue;
    const number = parsePhoneNumberFromString(phone, {
      defaultCountry: country_code?.toUpperCase() as CountryCode | undefined,
      extract: false,
    });
    if (number?.isValid()) return number.number;
  }
  return undefined;
}

const MAXIMUM_NAME_LENGTH = 30;

/**
 * Returns the first name without anything that could be a link or a phone number. The shopper typed
 * it, and it goes out under the store's sender id to a number that they typed too.
 */
export function cleanName(name: string | null | undefined): string | undefined {
  const letters = (name ?? "").normalize("NFC").replace(/[^\p{L}\p{M}'’-]+/gu, " ");
  return [...letters.trim()].slice(0, MAXIMUM_NAME_LENGTH).join("").trim() || undefined;
}
