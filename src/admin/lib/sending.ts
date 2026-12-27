import { toast } from "@medusajs/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sdk, type Sms } from "./api";
import type { Cost } from "./cost";
import { useAfterPause } from "./use-after-pause";

const MESSAGES = "/admin/rayo-sms/messages";
const MESSAGES_KEY = ["rayo-sms", "messages"];

/** What an SMS is about. */
export interface About {
  order_id?: string;
  customer_id?: string;
}

export interface NewSms extends About {
  to: string;
  /** Without it, the default sender. */
  from?: string;
  text: string;
  /** Without it, now. */
  send_at?: string;
}

/** Whether the store lets admin users send, and whether it only simulates its SMS. */
export function useSending() {
  return useQuery({
    queryKey: ["rayo-sms", "sending"],
    queryFn: () =>
      sdk.client.fetch<{ enabled: boolean; simulate: boolean }>("/admin/rayo-sms/sending"),
    staleTime: Infinity,
  });
}

/** The mobile number of an order's customer, or of a customer. */
export function useRecipient({ order_id, customer_id }: About, enabled: boolean) {
  const owner = order_id ? `orders/${order_id}` : `customers/${customer_id}`;
  return useQuery({
    queryKey: ["rayo-sms", "recipient", owner],
    queryFn: () => sdk.client.fetch<{ to: string | null }>(`/admin/rayo-sms/${owner}/recipient`),
    enabled: enabled && !!(order_id ?? customer_id),
  });
}

/** The length and cost of a text, a moment after the admin stops typing. */
export function useCost(text: string, to: string | undefined) {
  const wanted = JSON.stringify({ text, to });
  const asked = useAfterPause(wanted);
  const query = useQuery({
    queryKey: ["rayo-sms", "cost", asked],
    queryFn: () =>
      sdk.client.fetch<Cost>("/admin/rayo-sms/cost", {
        method: "POST",
        body: JSON.parse(asked) as object,
      }),
    enabled: (JSON.parse(asked) as { text: string }).text !== "",
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  return text === "" ? undefined : query.data;
}

export function useSendSms(onSent: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sms: NewSms) =>
      sdk.client.fetch<{ simulated: boolean }>(MESSAGES, { method: "POST", body: sms }),
    onSuccess: ({ simulated }, { send_at }) => {
      const done = send_at ? "SMS scheduled" : simulated ? "SMS simulated" : "SMS sent";
      toast.success(simulated ? `${done}: this store sends nothing` : done);
      onSent();
    },
    // One that failed is in the list too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: MESSAGES_KEY }),
  });
}

export function useCancelSms() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: Sms) => sdk.client.fetch(`${MESSAGES}/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success("SMS canceled");
    },
    onError: (error) => {
      toast.error("The SMS was not canceled", { description: error.message });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: MESSAGES_KEY }),
  });
}
