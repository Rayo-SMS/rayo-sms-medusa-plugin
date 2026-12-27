import { Select } from "@medusajs/ui";

interface SenderSelectProps {
  id: string;
  senders: string[];
  value: string | undefined;
  onChange: (sender: string) => void;
}

/** Chooses one of the account's sender ids. */
export function SenderSelect({ id, senders, value, onChange }: SenderSelectProps) {
  return (
    <Select value={value ?? ""} onValueChange={onChange} disabled={senders.length === 0}>
      <Select.Trigger id={id}>
        <Select.Value placeholder="Choose a sender" />
      </Select.Trigger>
      <Select.Content>
        {senders.map((sender) => (
          <Select.Item key={sender} value={sender}>
            {sender}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
}
