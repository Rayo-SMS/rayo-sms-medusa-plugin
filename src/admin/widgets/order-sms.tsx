import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { SmsBox } from "../components/sms-box";

/** The SMS that the store sent about an order, on the order's page. */
const OrderSms = ({ data: order }: { data: { id: string } }) => {
  const about = { order_id: order.id };
  return <SmsBox about={about} query={about} empty="No SMS was sent about this order." />;
};

export default OrderSms;

// The id keeps the place that a merchant gives the box on the page.
export const config = defineWidgetConfig({
  id: "rayo-sms:order-sms",
  zone: "order.details.side.after",
});
