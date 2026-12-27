import { StatusBadge, Text, Tooltip } from "@medusajs/ui";
import type { Sms } from "../lib/api";
import { statusView } from "../lib/statuses";

/** The status of an SMS, and when a scheduled one goes out. */
export function SmsStatus({ sms }: { sms: Sms }) {
  if (sms.status !== "scheduled" || !sms.send_at) return <Badge sms={sms} />;
  return (
    <div className="flex flex-col items-start gap-y-1 py-1">
      <Badge sms={sms} />
      <Text size="xsmall" className="text-ui-fg-subtle whitespace-nowrap">
        {formatDate(sms.send_at)}
      </Text>
    </div>
  );
}

/** The error of an SMS, or what its status means, appears on hover. */
function Badge({ sms }: { sms: Sms }) {
  const { label, color, hint } = statusView(sms);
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
