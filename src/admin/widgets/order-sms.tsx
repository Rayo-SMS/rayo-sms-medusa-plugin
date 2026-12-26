import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Container, Heading, Text } from "@medusajs/ui";
import { formatDate, SmsStatus, SmsText } from "../components/sms-cells";
import { useSms } from "../lib/api";

/** More SMS than an order gets. The heading shows how many there are, if it ever gets more. */
const LIMIT = 50;

/** The SMS that the store sent about an order, on the order's page. */
const OrderSms = ({ data: order }: { data: { id: string } }) => {
  const { data, isLoading, isError } = useSms({ limit: LIMIT, order_id: order.id });
  if (isLoading) return null;

  const messages = data?.messages ?? [];
  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{data && data.count > LIMIT ? `SMS (${data.count})` : "SMS"}</Heading>
      </div>
      {messages.map((sms) => (
        <div key={sms.id} className="flex flex-col gap-y-1 px-6 py-4">
          <div className="flex items-center justify-between gap-x-4">
            <Text size="small" className="text-ui-fg-subtle">
              {`${formatDate(sms.created_at)} · ${sms.to}`}
            </Text>
            <SmsStatus sms={sms} />
          </div>
          <SmsText sms={sms} />
        </div>
      ))}
      {messages.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError ? "The SMS could not be loaded." : "No SMS was sent about this order."}
        </Text>
      )}
    </Container>
  );
};

export default OrderSms;

// The id keeps the place that a merchant gives the box on the page.
export const config = defineWidgetConfig({
  id: "rayo-sms:order-sms",
  zone: "order.details.side.after",
});
