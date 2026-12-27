import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Hint,
  Input,
  Label,
  RadioGroup,
  Text,
  Textarea,
} from "@medusajs/ui";
import { useId, useState } from "react";
import { formatCost } from "../lib/cost";
import { isFullNumber } from "../lib/numbers";
import { senderChoice, type Senders } from "../lib/senders";
import { type About, useCost, useSendSms } from "../lib/sending";
import { SenderSelect } from "./sender-select";

const MINUTE_MS = 60_000;

/** Rayo SMS takes a time that is more than five minutes away. */
const SHORTEST_DELAY_MS = 5 * MINUTE_MS;

interface SendSmsDrawerProps {
  to: string;
  text?: string;
  /** The sender of the SMS that is sent again. */
  from?: string | null;
  /** `undefined` when they could not be loaded. The store then uses its default sender. */
  senders: Senders | undefined;
  about: About;
  /** What the admin should know before sending. */
  notices: string[];
  simulate: boolean;
  onClose: () => void;
}

/** Writes an SMS to one mobile number, to send now or later. */
export function SendSmsDrawer({
  to: firstTo,
  text: firstText = "",
  from: earlierFrom,
  senders,
  about,
  notices,
  simulate,
  onClose,
}: SendSmsDrawerProps) {
  const id = useId();
  const [to, setTo] = useState(firstTo);
  const [text, setText] = useState(firstText);
  const choice = senders && senderChoice(senders, earlierFrom);
  const [from, setFrom] = useState(choice?.first);
  const [isLater, setIsLater] = useState(false);
  const [sendAt, setSendAt] = useState<Date | null>(nextHour);
  const send = useSendSms(onClose);

  const isNumber = isFullNumber(to);
  const cost = useCost(text.trim(), isNumber ? to.trim() : undefined);
  const isTooSoon = isLater && !!sendAt && sendAt.getTime() - Date.now() <= SHORTEST_DELAY_MS;
  const canSend =
    isNumber && text.trim() !== "" && (!choice || !!from) && (!isLater || (!!sendAt && !isTooSoon));

  /** Changes the form, and takes away the error of what it had before. */
  function change(update: () => void) {
    update();
    send.reset();
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Send SMS</Drawer.Title>
          <Drawer.Description>
            {simulate
              ? "This store only simulates its SMS, so nothing arrives and no credits are used."
              : "To one mobile number. It uses your Rayo SMS credits."}
          </Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-1 flex-col gap-y-6 overflow-y-auto">
          {notices.length > 0 && (
            <Alert variant="warning">
              {notices.map((notice) => (
                <p key={notice}>{notice}</p>
              ))}
            </Alert>
          )}
          {choice && (
            <div className="flex flex-col gap-y-2">
              <Label htmlFor={`${id}-from`} size="small" weight="plus">
                Sender
              </Label>
              <SenderSelect
                id={`${id}-from`}
                senders={choice.options}
                value={from}
                onChange={(value) => change(() => setFrom(value))}
              />
              {choice.notice && <Hint>{choice.notice}</Hint>}
            </div>
          )}
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={`${id}-to`} size="small" weight="plus">
              Mobile number
            </Label>
            <Input
              id={`${id}-to`}
              type="tel"
              placeholder="+306900000001"
              value={to}
              onChange={({ target }) => change(() => setTo(target.value))}
            />
            {to.trim() !== "" && !isNumber && (
              <Hint>Write the number with + and the country code, such as +306900000001.</Hint>
            )}
          </div>
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={`${id}-text`} size="small" weight="plus">
              Text
            </Label>
            <Textarea
              id={`${id}-text`}
              rows={5}
              maxLength={1000}
              value={text}
              onChange={({ target }) => change(() => setText(target.value))}
            />
            <Text size="xsmall" className="text-ui-fg-subtle min-h-5">
              {cost && (cost.cost ? formatCost(cost.cost) : cost.cost_problem)}
            </Text>
          </div>
          <div className="flex flex-col gap-y-3">
            <Label size="small" weight="plus" id={`${id}-when`}>
              When
            </Label>
            <RadioGroup
              aria-labelledby={`${id}-when`}
              className="flex gap-x-6"
              value={isLater ? "later" : "now"}
              onValueChange={(value) => change(() => setIsLater(value === "later"))}
            >
              {["now", "later"].map((value) => (
                <div key={value} className="flex items-center gap-x-2">
                  <RadioGroup.Item id={`${id}-${value}`} value={value} />
                  <Label htmlFor={`${id}-${value}`} size="small">
                    {value === "now" ? "Now" : "Later"}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {isLater && (
              <>
                <DatePicker
                  aria-label="Date and time"
                  granularity="minute"
                  modal
                  value={sendAt}
                  onChange={(value) => change(() => setSendAt(value))}
                />
                {isTooSoon && (
                  <Hint variant="error">Choose a time that is more than 5 minutes from now.</Hint>
                )}
                <Text size="small" className="text-ui-fg-subtle">
                  {`In the time zone of your browser, ${timeZone()}. The SMS goes out at this time, or up to 5 minutes later.`}
                </Text>
              </>
            )}
          </div>
        </Drawer.Body>
        <Drawer.Footer className="flex-col items-stretch gap-y-2">
          {send.error && <Hint variant="error">{send.error.message}</Hint>}
          <div className="flex items-center justify-end gap-x-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSend}
              isLoading={send.isPending}
              onClick={() =>
                send.mutate({
                  ...about,
                  to: to.trim(),
                  from,
                  text: text.trim(),
                  ...(isLater && sendAt && { send_at: sendAt.toISOString() }),
                })
              }
            >
              {isLater ? "Schedule" : "Send"}
            </Button>
          </div>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}

/** The first full hour that is not too soon. */
function nextHour(): Date {
  const time = new Date(Date.now() + 2 * SHORTEST_DELAY_MS);
  time.setMinutes(60, 0, 0);
  return time;
}

function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
