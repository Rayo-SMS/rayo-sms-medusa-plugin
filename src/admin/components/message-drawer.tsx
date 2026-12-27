import { Button, Drawer, Hint, Input, Label, Select, Switch, Text, usePrompt } from "@medusajs/ui";
import { useId, useState } from "react";
import {
  type GeneralForm,
  languageName,
  type MessageForm,
  MESSAGES,
  type MessageSettings,
  RECIPIENTS,
  type Recipients,
  useSaveSetting,
} from "../lib/settings";
import { TestSms } from "./test-sms";
import { TextEditor } from "./text-editor";

interface MessageDrawerProps {
  settings: MessageSettings;
  general: GeneralForm;
  simulate: boolean;
  onClose: () => void;
}

/** Edits one order message. Nothing changes in the store until it is saved. */
export function MessageDrawer({ settings, general, simulate, onClose }: MessageDrawerProps) {
  const { message, placeholders } = settings;
  const id = useId();
  const prompt = usePrompt();
  const { enabled, to, team_text } = settings;
  const [saved] = useState<MessageForm>(() => {
    // The database keeps the languages in an order of its own.
    const { [general.language]: own, ...others } = settings.text;
    const text = own === undefined ? others : { [general.language]: own, ...others };
    return { enabled, to, text, team_text };
  });
  const [form, setForm] = useState(saved);
  const [newLanguage, setNewLanguage] = useState("");
  const save = useSaveSetting(`messages/${message}`, onClose);
  function change(changes: Partial<MessageForm>) {
    setForm({ ...form, ...changes });
    save.reset();
  }

  const toCustomer = form.to !== "team";
  const toTeam = form.to !== "customer";
  const code = newLanguage.trim().toLowerCase();
  const canAdd = /^[a-z]{2,3}$/.test(code) && !(code in form.text);
  const customerLabel = (language: string) => `Customer, ${languageName(language)}`;
  const teamLabel = `Team, ${languageName(general.language)}`;
  const texts = [
    ...(toCustomer
      ? Object.entries(form.text).map(([language, text]) => ({
          label: customerLabel(language),
          language,
          text,
        }))
      : []),
    ...(toTeam ? [{ label: teamLabel, language: general.language, text: form.team_text }] : []),
  ];

  async function close() {
    const isChanged = JSON.stringify(form) !== JSON.stringify(saved);
    // The prompt closes on Escape, also on the one that is opening it now.
    await new Promise((resolve) => setTimeout(resolve));
    const confirmed =
      !isChanged ||
      (await prompt({
        title: "Leave without saving?",
        description: "Your changes to this message will be lost.",
        confirmText: "Leave",
      }));
    if (confirmed) onClose();
  }

  async function reset() {
    const confirmed = await prompt({
      title: "Reset this message?",
      description: settings.is_configured
        ? "What was saved here is deleted, and the store uses medusa-config.ts again."
        : "What was saved here is deleted, and the message is off, with the plugin's own texts.",
      confirmText: "Reset",
    });
    if (confirmed) save.mutate(undefined);
  }

  return (
    <Drawer open onOpenChange={(open) => !open && void close()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{MESSAGES[message]?.title ?? message}</Drawer.Title>
          <Drawer.Description>{MESSAGES[message]?.when}</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-1 flex-col gap-y-6 overflow-y-auto">
          <div className="flex items-center justify-between">
            <Label htmlFor={id} size="small" weight="plus">
              Send this message
            </Label>
            <Switch
              id={id}
              checked={form.enabled}
              onCheckedChange={(enabled) => change({ enabled })}
            />
          </div>
          <div className="flex flex-col gap-y-2">
            <Label size="small" weight="plus">
              Who gets it
            </Label>
            <Select value={form.to} onValueChange={(to) => change({ to: to as Recipients })}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {Object.entries(RECIPIENTS).map(([to, label]) => (
                  <Select.Item key={to} value={to}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
            {toTeam && general.team_numbers.length === 0 && (
              <Hint variant="error">Add a mobile number to the team first.</Hint>
            )}
          </div>
          {toCustomer &&
            Object.entries(form.text).map(([language, text]) => (
              <TextEditor
                key={language}
                label={customerLabel(language)}
                message={message}
                language={language}
                text={text}
                placeholders={placeholders}
                onChange={(changed) => change({ text: { ...form.text, [language]: changed } })}
                onRemove={
                  // Orders in other languages get this one.
                  language === general.language
                    ? undefined
                    : () =>
                        change({
                          text: Object.fromEntries(
                            Object.entries(form.text).filter(([other]) => other !== language),
                          ),
                        })
                }
              />
            ))}
          {toCustomer && (
            <div className="flex flex-col gap-y-1">
              <div className="flex gap-x-2">
                <Input
                  aria-label="Code of the language to add"
                  placeholder="Language code, such as de"
                  value={newLanguage}
                  onChange={({ target }) => setNewLanguage(target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0"
                  disabled={!canAdd}
                  onClick={() => {
                    change({ text: { ...form.text, [code]: "" } });
                    setNewLanguage("");
                  }}
                >
                  Add language
                </Button>
              </div>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {`Each customer gets the text in the order's language, or else in ${languageName(general.language)}.`}
              </Text>
            </div>
          )}
          {toTeam && (
            <TextEditor
              label={teamLabel}
              message={message}
              language={general.language}
              text={form.team_text}
              placeholders={placeholders}
              onChange={(team_text) => change({ team_text })}
            />
          )}
          <Text size="xsmall" className="text-ui-fg-subtle">
            {
              "Put a part in [[ ]] to leave it out when its value is missing, such as [[Dear {{customer.first_name}}, ]]."
            }
          </Text>
          {texts.length > 0 && (
            <div className="border-t pt-6">
              <TestSms message={message} texts={texts} simulate={simulate} />
            </div>
          )}
        </Drawer.Body>
        <Drawer.Footer className="flex-col items-stretch gap-y-2">
          {save.error && <Hint variant="error">{save.error.message}</Hint>}
          <div className="flex items-center gap-x-2">
            {settings.is_saved && (
              <Button type="button" variant="transparent" onClick={() => void reset()}>
                Reset
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              className="ml-auto"
              onClick={() => void close()}
            >
              Cancel
            </Button>
            <Button type="button" isLoading={save.isPending} onClick={() => save.mutate(form)}>
              Save
            </Button>
          </div>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}
