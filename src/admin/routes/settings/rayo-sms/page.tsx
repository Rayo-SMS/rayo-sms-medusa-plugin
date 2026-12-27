import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ChatBubble } from "@medusajs/icons";
import { Alert, Badge, Button, Container, Heading, StatusBadge, Text, Tooltip } from "@medusajs/ui";
import { useState } from "react";
import { GeneralDrawer } from "../../../components/general-drawer";
import { MessageDrawer } from "../../../components/message-drawer";
import { SenderDrawer } from "../../../components/sender-drawer";
import { useSenders } from "../../../lib/senders";
import { languageName, MESSAGES, RECIPIENTS, useSettings } from "../../../lib/settings";

/** The default sender and the settings of the order messages. */
const RayoSmsSettingsPage = () => {
  const { data, error, isPending } = useSettings();
  const senders = useSenders();
  const [editing, setEditing] = useState<string>();
  const close = () => setEditing(undefined);

  if (isPending) return <Container className="h-40 animate-pulse" />;
  if (!data) {
    return <Alert variant="error">{`The settings could not be loaded. ${error.message}`}</Alert>;
  }
  const { general, messages, sender, simulate } = data;
  const message = messages.find((one) => one.message === editing);

  return (
    <div className="flex flex-col gap-y-3">
      {simulate && (
        <Alert variant="info">
          This store only simulates its SMS: nothing is sent to a phone, and no credits are used.
        </Alert>
      )}
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Heading>Default sender</Heading>
              <Replaced settings={sender} />
            </div>
            <Text size="small" className="text-ui-fg-subtle">
              For the order messages and the SMS that you send from the admin.
            </Text>
          </div>
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            // The form starts with the senders, so it waits for them.
            disabled={senders.isLoading}
            onClick={() => setEditing("sender")}
          >
            Edit
            <span className="sr-only">default sender</span>
          </Button>
        </div>
        <Row name="Sender" value={sender.sender ?? "–"} />
        {senders.data?.is_default_usable === false && (
          <Text size="small" className="text-ui-fg-error px-6 py-4">
            It is not active and confirmed in your Rayo SMS account, so SMS from it are not sent.
          </Text>
        )}
        {sender.is_saved && sender.sender !== sender.configured_sender && (
          <Text size="small" className="text-ui-fg-subtle px-6 py-4">
            {`SMS that your store's own code sends go out from '${sender.configured_sender}' of medusa-config.ts, unless the code chooses another sender.`}
          </Text>
        )}
      </Container>
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">Order messages</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            The SMS that your store sends by itself when something happens to an order. Each one
            uses credits.
          </Text>
        </div>
        {messages.map((one) => (
          <div key={one.message} className="flex items-center gap-x-4 px-6 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Text size="small" weight="plus" leading="compact">
                  {MESSAGES[one.message]?.title ?? one.message}
                </Text>
                <Replaced settings={one} />
              </div>
              <Text size="small" className="text-ui-fg-subtle">
                {[MESSAGES[one.message]?.when, one.enabled && RECIPIENTS[one.to]]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {one.problem && (
                <Text size="small" className="text-ui-fg-error">
                  {`It is not sent. ${one.problem}`}
                </Text>
              )}
            </div>
            <StatusBadge
              className="shrink-0"
              color={one.problem ? "red" : one.enabled ? "green" : "grey"}
            >
              {one.problem ? "Not sent" : one.enabled ? "On" : "Off"}
            </StatusBadge>
            <Button size="small" variant="secondary" onClick={() => setEditing(one.message)}>
              Edit
              <span className="sr-only">{MESSAGES[one.message]?.title}</span>
            </Button>
          </div>
        ))}
      </Container>
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Heading level="h2">Language and team</Heading>
            <Replaced settings={general} />
          </div>
          <Button size="small" variant="secondary" onClick={() => setEditing("general")}>
            Edit
            <span className="sr-only">language and team</span>
          </Button>
        </div>
        <Row name="Language" value={languageName(general.language)} />
        <Row name="Team's mobile numbers" value={general.team_numbers.join(", ") || "–"} />
      </Container>
      {message && (
        <MessageDrawer
          key={message.message}
          settings={message}
          general={general}
          simulate={simulate}
          onClose={close}
        />
      )}
      {editing === "sender" && (
        <SenderDrawer settings={sender} senders={senders.data} onClose={close} />
      )}
      {editing === "general" && <GeneralDrawer general={general} onClose={close} />}
    </div>
  );
};

function Row({ name, value }: { name: string; value: string }) {
  return (
    <div className="text-ui-fg-subtle grid grid-cols-2 px-6 py-4">
      <Text size="small" weight="plus" leading="compact">
        {name}
      </Text>
      <Text size="small" leading="compact" className="break-words">
        {value}
      </Text>
    </div>
  );
}

/** Tells developers why a change in medusa-config.ts has no effect. */
function Replaced({ settings }: { settings: { is_saved: boolean; is_configured: boolean } }) {
  if (!settings.is_saved || !settings.is_configured) return null;
  return (
    <Tooltip content="medusa-config.ts has settings for this too. They are not used, because it was saved here.">
      <Badge size="2xsmall" className="whitespace-nowrap">
        Replaces medusa-config.ts
      </Badge>
    </Tooltip>
  );
}

export default RayoSmsSettingsPage;

export const config = defineRouteConfig({ label: "Rayo SMS", icon: ChatBubble });

export const handle = { breadcrumb: () => "Rayo SMS" };
