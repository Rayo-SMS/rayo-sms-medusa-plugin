import { Container, Heading, Text } from "@medusajs/ui";
import { type SmsQuery, useSms } from "../lib/api";
import type { About } from "../lib/sending";
import { SendSmsButton, SmsAction } from "./send-sms";
import { formatDate, SmsStatus, SmsText } from "./sms-cells";

/** More SMS than an order gets. The heading shows how many there are, if there are ever more. */
const LIMIT = 50;

interface SmsBoxProps {
  about: About;
  /** Which SMS to show, `undefined` for none. */
  query: Omit<SmsQuery, "limit"> | undefined;
  /** What to say when there are none. */
  empty: string;
}

/** Some of the store's SMS, on the page of what they are about. */
export function SmsBox({ about, query, empty }: SmsBoxProps) {
  const { data, isLoading, isError } = useSms({ limit: LIMIT, ...query }, !!query);
  if (isLoading) return null;

  const messages = data?.messages ?? [];
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading level="h2">{data && data.count > LIMIT ? `SMS (${data.count})` : "SMS"}</Heading>
        <SendSmsButton about={about} />
      </div>
      {messages.map((sms) => (
        <div key={sms.id} className="flex flex-col gap-y-1 px-6 py-4">
          <div className="flex items-start justify-between gap-x-4">
            <Text size="small" className="text-ui-fg-subtle">
              {`${formatDate(sms.created_at)} · ${sms.to}`}
            </Text>
            <SmsStatus sms={sms} />
          </div>
          <div className="flex items-end justify-between gap-x-4">
            <SmsText sms={sms} />
            <SmsAction sms={sms} />
          </div>
        </div>
      ))}
      {messages.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError ? "The SMS could not be loaded." : empty}
        </Text>
      )}
    </Container>
  );
}
