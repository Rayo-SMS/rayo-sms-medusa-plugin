import { toast } from "@medusajs/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sdk } from "./api";
import type { Cost } from "./cost";
import { SENDERS_KEY } from "./senders";
import { useAfterPause } from "./use-after-pause";

export type Recipients = "customer" | "team" | "both";

interface Origin {
  /** Whether it was saved on the page, and so replaces what medusa-config.ts has. */
  is_saved: boolean;
  is_configured: boolean;
}

export interface MessageForm {
  enabled: boolean;
  to: Recipients;
  text: Record<string, string>;
  team_text: string;
}

export interface MessageSettings extends MessageForm, Origin {
  message: string;
  placeholders: string[];
  problem: string | null;
}

export interface GeneralForm {
  language: string;
  team_numbers: string[];
}

export interface SenderForm {
  sender: string;
}

export interface SenderSettings extends Origin {
  sender: string | null;
  /** The sender in medusa-config.ts, which the store's own code uses. */
  configured_sender: string | null;
}

export interface Settings {
  simulate: boolean;
  sender: SenderSettings;
  general: GeneralForm & Origin;
  messages: MessageSettings[];
}

export interface Preview extends Cost {
  text: string | null;
  problem: string | null;
}

export interface ExampleText {
  message: string;
  language: string;
  text: string;
  to?: string;
}

const SETTINGS = "/admin/rayo-sms/settings";
const SETTINGS_KEY = ["rayo-sms", "settings"];

/** What each message is called on the page, and when it is sent. */
export const MESSAGES: Record<string, { title: string; when: string }> = {
  placed: { title: "Order placed", when: "An order is placed" },
  shipped: { title: "Order shipped", when: "A fulfillment is marked as shipped" },
  delivered: { title: "Order delivered", when: "A fulfillment is marked as delivered" },
  canceled: { title: "Order canceled", when: "An order is canceled" },
  refunded: { title: "Payment refunded", when: "A payment is refunded, fully or in part" },
};

export const RECIPIENTS: Record<Recipients, string> = {
  customer: "Customer",
  team: "Team",
  both: "Customer and team",
};

export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function useSettings() {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: () => sdk.client.fetch<Settings>(SETTINGS) });
}

/** Saves a setting, such as `messages/placed`, or resets it when there is no form. */
export function useSaveSetting(path: string, onSaved: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form?: MessageForm | GeneralForm | SenderForm) =>
      sdk.client.fetch<Settings>(`${SETTINGS}/${path}`, {
        method: form ? "POST" : "DELETE",
        body: form,
      }),
    onSuccess: (settings, form) => {
      queryClient.setQueryData(SETTINGS_KEY, settings);
      // They have the default sender in them.
      void queryClient.invalidateQueries({ queryKey: SENDERS_KEY });
      toast.success(form ? "Saved" : "Reset");
      onSaved();
    },
  });
}

/** The text with example values and its cost, a moment after the admin stops typing. */
export function usePreview(example: ExampleText) {
  const wanted = JSON.stringify(example);
  const asked = useAfterPause(wanted);

  const query = useQuery({
    queryKey: ["rayo-sms", "preview", asked],
    queryFn: () =>
      sdk.client.fetch<Preview>("/admin/rayo-sms/preview", {
        method: "POST",
        body: JSON.parse(asked) as ExampleText,
      }),
    enabled: (JSON.parse(asked) as ExampleText).text.trim() !== "",
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  /** Whether the preview is of another text than the one on the screen. */
  const isOld = asked !== wanted || query.isPlaceholderData || query.isFetching;
  return { preview: example.text.trim() === "" ? undefined : query.data, isOld };
}

export function useSendTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (example: ExampleText) =>
      sdk.client.fetch<{ simulated: boolean }>("/admin/rayo-sms/test-sms", {
        method: "POST",
        body: example,
      }),
    onSuccess: ({ simulated }) => {
      toast.success(simulated ? "Test SMS simulated: nothing was sent" : "Test SMS sent");
    },
    // A test that failed is in the list of SMS too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["rayo-sms", "messages"] }),
  });
}
