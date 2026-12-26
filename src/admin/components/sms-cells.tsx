import { StatusBadge, Text, Tooltip } from "@medusajs/ui";
import type { Sms } from "../lib/api";
import { statusView } from "../lib/statuses";

/** The status of an SMS. Its error, or what the status means, appears on hover. */
export function SmsStatus({ sms }: { sms: Sms }) {
  const { label, color, hint } = statusView(sms.status);
  const explanation = sms.error_description ?? hint;
  const badge = <StatusBadge color={color}>{label}</StatusBadge>;
  if (!explanation) return badge;
  return (
    <Tooltip content={explanation}>
      <span className="inline-flex">{badge}</span>
    </Tooltip>
  );
}

/** The text of an SMS, on several lines when it is long. */
export function SmsText({ sms }: { sms: Sms }) {
  if (sms.text !== null) {
    return (
      <Text size="small" className="whitespace-pre-wrap break-words">
        {sms.text}
      </Text>
    );
  }
  return (
    <Text size="small" className="text-ui-fg-muted">
      {sms.text_masked ? "Masked" : "–"}
    </Text>
  );
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function formatDate(date: string): string {
  return DATE_FORMAT.format(new Date(date));
}
