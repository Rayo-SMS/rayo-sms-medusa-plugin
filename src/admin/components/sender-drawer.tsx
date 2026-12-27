import { Alert, Button, Drawer, Hint, Label, Text, usePrompt } from "@medusajs/ui";
import { useId, useState } from "react";
import { senderChoice, type Senders } from "../lib/senders";
import { type SenderSettings, useSaveSetting } from "../lib/settings";
import { SenderSelect } from "./sender-select";

interface SenderDrawerProps {
  settings: SenderSettings;
  /** `undefined` when they could not be loaded. */
  senders: Senders | undefined;
  onClose: () => void;
}

/** Chooses the default sender. */
export function SenderDrawer({ settings, senders, onClose }: SenderDrawerProps) {
  const id = useId();
  const prompt = usePrompt();
  const usable = senders?.senders ?? undefined;
  const [sender, setSender] = useState(() => senders && senderChoice(senders, null).first);
  const save = useSaveSetting("sender", onClose);

  async function reset() {
    const confirmed = await prompt({
      title: "Reset the default sender?",
      description: `What was saved here is deleted, and the store sends from '${settings.configured_sender}' of medusa-config.ts again.`,
      confirmText: "Reset",
    });
    if (confirmed) save.mutate(undefined);
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Default sender</Drawer.Title>
          <Drawer.Description>What your customers see as the sender</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-1 flex-col gap-y-6 overflow-y-auto">
          {!usable && (
            <Alert variant="warning">
              Rayo SMS does not answer now, so the sender cannot be changed. Try again later.
            </Alert>
          )}
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={id} size="small" weight="plus">
              Sender
            </Label>
            <SenderSelect
              id={id}
              senders={usable ?? []}
              value={usable && sender}
              onChange={(value) => {
                setSender(value);
                save.reset();
              }}
            />
            <Text size="small" className="text-ui-fg-subtle">
              The active and confirmed sender ids of your Rayo SMS account. To add one, use the Rayo
              SMS web application.
            </Text>
          </div>
        </Drawer.Body>
        <Drawer.Footer className="flex-col items-stretch gap-y-2">
          {save.error && <Hint variant="error">{save.error.message}</Hint>}
          <div className="flex items-center gap-x-2">
            {settings.is_saved && (
              <Button type="button" variant="transparent" onClick={() => void reset()}>
                Reset
              </Button>
            )}
            <Button type="button" variant="secondary" className="ml-auto" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!usable || !sender}
              isLoading={save.isPending}
              onClick={() => sender && save.mutate({ sender })}
            >
              Save
            </Button>
          </div>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}
