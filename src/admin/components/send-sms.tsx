import { Button, usePrompt } from "@medusajs/ui";
import { useState } from "react";
import type { Sms } from "../lib/api";
import { useSenders } from "../lib/senders";
import { type About, useCancelSms, useRecipient, useSending } from "../lib/sending";
import { SendSmsDrawer } from "./send-sms-drawer";
import { formatDate } from "./sms-cells";

/** Opens the form for a new SMS. It shows nothing in a store that does not send from the admin. */
export function SendSmsButton({ about = {} }: { about?: About }) {
  const [isOpen, setIsOpen] = useState(false);
  const { data: sending } = useSending();
  const isAboutSomeone = !!(about.order_id ?? about.customer_id);
  const recipient = useRecipient(about, !!sending?.enabled);
  const senders = useSenders(!!sending?.enabled);
  if (!sending?.enabled) return null;

  const hasNoNumber = isAboutSomeone && recipient.data?.to === null;
  return (
    <>
      <Button
        type="button"
        size="small"
        variant="secondary"
        className="shrink-0"
        // The form starts with the number and the sender, so it waits for them.
        disabled={(isAboutSomeone && recipient.isLoading) || senders.isLoading}
        onClick={() => setIsOpen(true)}
      >
        Send SMS
      </Button>
      {isOpen && (
        <SendSmsDrawer
          to={recipient.data?.to ?? ""}
          senders={senders.data}
          about={about}
          notices={hasNoNumber ? ["No mobile number was found, so write it yourself."] : []}
          simulate={sending.simulate}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

/** What an admin can do with an SMS: cancel one that waits for its time, or send another again. */
export function SmsAction({ sms }: { sms: Sms }) {
  return sms.status === "scheduled" ? <CancelButton sms={sms} /> : <ResendButton sms={sms} />;
}

function CancelButton({ sms }: { sms: Sms }) {
  const prompt = usePrompt();
  const cancel = useCancelSms();

  async function confirm() {
    const confirmed = await prompt({
      title: "Cancel this SMS?",
      description: `The SMS to ${sms.to}, scheduled for ${formatDate(sms.send_at!)}, will not be sent.`,
      confirmText: "Cancel the SMS",
      cancelText: "Keep it",
    });
    if (confirmed) cancel.mutate(sms);
  }

  return (
    <Button
      type="button"
      size="small"
      variant="transparent"
      className="shrink-0"
      isLoading={cancel.isPending}
      onClick={() => void confirm()}
    >
      Cancel
    </Button>
  );
}

function ResendButton({ sms }: { sms: Sms }) {
  const [isOpen, setIsOpen] = useState(false);
  const { data: sending } = useSending();
  const senders = useSenders(!!sending?.enabled);
  if (!sending?.enabled) return null;
  return (
    <>
      <Button
        type="button"
        size="small"
        variant="transparent"
        className="shrink-0"
        disabled={senders.isLoading}
        onClick={() => setIsOpen(true)}
      >
        Resend
      </Button>
      {isOpen && (
        <SendSmsDrawer
          to={sms.to}
          text={sms.text ?? ""}
          from={sms.from}
          senders={senders.data}
          about={sms.order_id ? { order_id: sms.order_id } : {}}
          notices={resendNotices(sms)}
          simulate={sending.simulate}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

const SIX_HOURS_MS = 6 * 60 * 60_000;

/** The statuses of an SMS that surely did not go out. */
const NOT_SENT = ["failure", "processing_error", "no_sms", "canceled"];

/** What an admin should know before sending an SMS again. */
function resendNotices(sms: Sms): string[] {
  const notices: string[] = [];
  if (sms.status === "delivered") {
    notices.push("This SMS was delivered.");
  } else if (sms.status === "send_failed") {
    notices.push("The store got no confirmation for this SMS, so it may have been sent.");
  } else if (sms.status !== "not_delivered" && !NOT_SENT.includes(sms.status)) {
    notices.push("This SMS may have arrived, or may still arrive.");
  }
  if (sms.text === null) {
    notices.push(
      sms.text_masked
        ? "Rayo SMS has masked its text, so write it again."
        : "Its text is not available, so write it again.",
    );
  }
  const sentAt = new Date(sms.send_at ?? sms.created_at).getTime();
  if (!NOT_SENT.includes(sms.status) && Date.now() - sentAt < SIX_HOURS_MS) {
    notices.push(
      "Rayo SMS does not send the same text to the same number twice within 6 hours. Change the " +
        "text, or schedule the SMS.",
    );
  }
  return notices;
}
