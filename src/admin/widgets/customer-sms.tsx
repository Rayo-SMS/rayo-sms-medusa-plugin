import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { SmsBox } from "../components/sms-box";
import { useRecipient, useSending } from "../lib/sending";

/** The SMS that went to a customer's mobile number, and a button to send one. */
const CustomerSms = ({ data: customer }: { data: { id: string } }) => {
  const about = { customer_id: customer.id };
  const { data: sending } = useSending();
  const { data: recipient } = useRecipient(about, !!sending?.enabled);
  if (!sending?.enabled || !recipient) return null;
  return (
    <SmsBox
      about={about}
      query={recipient.to === null ? undefined : { q: recipient.to }}
      empty={
        recipient.to === null
          ? "This customer has no mobile number."
          : `No SMS was sent to ${recipient.to}.`
      }
    />
  );
};

export default CustomerSms;

// The id keeps the place that a merchant gives the box on the page.
export const config = defineWidgetConfig({
  id: "rayo-sms:customer-sms",
  zone: "customer.details.side.after",
});
