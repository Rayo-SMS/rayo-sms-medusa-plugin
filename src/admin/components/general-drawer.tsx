import { Button, Drawer, Hint, Input, Label, Text, Textarea, usePrompt } from "@medusajs/ui";
import { useId, useState } from "react";
import { type Settings, useSaveSetting } from "../lib/settings";

/** Edits what all the order messages share: the store's language and the team's numbers. */
export function GeneralDrawer({
  general,
  onClose,
}: {
  general: Settings["general"];
  onClose: () => void;
}) {
  const id = useId();
  const prompt = usePrompt();
  const [language, setLanguage] = useState(general.language);
  const [numbers, setNumbers] = useState(general.team_numbers.join("\n"));
  const save = useSaveSetting("general", onClose);

  async function reset() {
    const confirmed = await prompt({
      title: "Reset the language and the team?",
      description: general.is_configured
        ? "What was saved here is deleted, and the store uses medusa-config.ts again."
        : "What was saved here is deleted: the language is English, and the team has no numbers.",
      confirmText: "Reset",
    });
    if (confirmed) save.mutate(undefined);
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Language and team</Drawer.Title>
          <Drawer.Description>For all the order messages</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-1 flex-col gap-y-6 overflow-y-auto">
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={`${id}-language`} size="small" weight="plus">
              Language
            </Label>
            <Input
              id={`${id}-language`}
              value={language}
              placeholder="en"
              onChange={({ target }) => setLanguage(target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              The code of a language, such as en or el. The team&apos;s SMS are in it, and so are
              those of orders whose own language has no text.
            </Text>
          </div>
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={`${id}-numbers`} size="small" weight="plus">
              Team&apos;s mobile numbers
            </Label>
            <Textarea
              id={`${id}-numbers`}
              rows={4}
              value={numbers}
              placeholder="+306900000001"
              onChange={({ target }) => setNumbers(target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              One in each line, with + and the country code. Each gets an SMS of its own, with its
              own cost.
            </Text>
          </div>
        </Drawer.Body>
        <Drawer.Footer className="flex-col items-stretch gap-y-2">
          {save.error && <Hint variant="error">{save.error.message}</Hint>}
          <div className="flex items-center gap-x-2">
            {general.is_saved && (
              <Button type="button" variant="transparent" onClick={() => void reset()}>
                Reset
              </Button>
            )}
            <Button type="button" variant="secondary" className="ml-auto" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              isLoading={save.isPending}
              onClick={() =>
                save.mutate({
                  language: language.trim().toLowerCase(),
                  team_numbers: numbers
                    .split("\n")
                    .map((number) => number.trim())
                    .filter(Boolean),
                })
              }
            >
              Save
            </Button>
          </div>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}
