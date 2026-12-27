import { Button, Hint, Input, Label, Select, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import { formatCost } from "../lib/cost";
import { isFullNumber } from "../lib/numbers";
import { usePreview, useSendTest } from "../lib/settings";

interface TestSmsProps {
  message: string;
  /** The texts on the screen, saved or not. */
  texts: { label: string; language: string; text: string }[];
  simulate: boolean;
}

/** Sends one of the texts, with example values, to a mobile number. */
export function TestSms({ message, texts, simulate }: TestSmsProps) {
  const id = useId();
  const [chosen, setChosen] = useState("0");
  const [to, setTo] = useState("");
  const send = useSendTest();

  const { language, text } = texts[Number(chosen)] ?? texts[0]!;
  const isNumber = isFullNumber(to);
  const example = { message, language, text, ...(isNumber && { to: to.trim() }) };
  const { preview, isOld } = usePreview(example);
  const canSend = isNumber && !isOld && !!preview?.text && !send.isPending;

  return (
    <div className="flex flex-col gap-y-3">
      <div>
        <Text size="small" weight="plus" leading="compact">
          Send a test SMS
        </Text>
        <Text size="small" className="text-ui-fg-subtle">
          {simulate
            ? "This store only simulates its SMS, so the test does not arrive and uses no credits."
            : "It sends the text on this page, with example values, and uses credits."}{" "}
          Rayo SMS does not send the same text to the same number twice within 6 hours.
        </Text>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-y-1">
          <Label size="small">Text</Label>
          <Select value={texts[Number(chosen)] ? chosen : "0"} onValueChange={setChosen}>
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {texts.map(({ label }, index) => (
                <Select.Item key={label} value={String(index)}>
                  {label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <div className="flex flex-col gap-y-1">
          <Label htmlFor={id} size="small">
            Mobile number
          </Label>
          <Input
            id={id}
            type="tel"
            placeholder="+306900000001"
            value={to}
            onChange={({ target }) => setTo(target.value)}
          />
        </div>
      </div>
      {to.trim() !== "" && !isNumber && (
        <Hint>Write the number with + and the country code, such as +306900000001.</Hint>
      )}
      {send.error && <Hint variant="error">{send.error.message}</Hint>}
      <div className="flex items-center justify-between gap-x-3">
        <Text size="xsmall" className="text-ui-fg-subtle">
          {isNumber &&
            !isOld &&
            preview &&
            (preview.cost ? formatCost(preview.cost) : (preview.problem ?? preview.cost_problem))}
        </Text>
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="shrink-0"
          disabled={!canSend}
          isLoading={send.isPending}
          onClick={() => send.mutate(example)}
        >
          Send test
        </Button>
      </div>
    </div>
  );
}
