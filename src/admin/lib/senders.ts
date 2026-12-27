import { useQuery } from "@tanstack/react-query";
import { sdk } from "./api";

export interface Senders {
  default_sender: string | null;
  /** `null` when Rayo SMS does not answer. */
  is_default_usable: boolean | null;
  /** The sender ids that an SMS can be sent from, `null` when Rayo SMS does not answer. */
  senders: string[] | null;
}

export const SENDERS_KEY = ["rayo-sms", "senders"];

export function useSenders(enabled = true) {
  return useQuery({
    queryKey: SENDERS_KEY,
    queryFn: () => sdk.client.fetch<Senders>("/admin/rayo-sms/senders"),
    enabled,
    staleTime: 60_000,
  });
}

/** Finds a sender id as Rayo SMS does, whatever the case of its letters is. */
function findSender(senders: string[], wanted: string | null | undefined): string | undefined {
  return senders.find((sender) => sender.toLowerCase() === wanted?.trim().toLowerCase());
}

/** What the form of an SMS offers: the senders, the one to start with, and what to know about it. */
export function senderChoice(data: Senders, earlier: string | null | undefined) {
  const { default_sender: byDefault, senders } = data;
  if (!senders) {
    // Without an answer nobody knows which are usable, so it offers the ones that it knows of.
    const known = [...new Set([earlier, byDefault].filter((sender) => !!sender))] as string[];
    return { options: known, first: known[0], notice: undefined };
  }
  const ofEarlier = findSender(senders, earlier);
  const first = ofEarlier ?? findSender(senders, byDefault);
  let notice: string | undefined;
  if (senders.length === 0) {
    notice = "Your Rayo SMS account has no active and confirmed sender id.";
  } else if (earlier && !ofEarlier) {
    notice = `'${earlier}', the sender of this SMS, cannot be used any more.`;
  } else if (!first && byDefault) {
    notice = `The default sender, '${byDefault}', cannot be used. Choose another.`;
  }
  return { options: senders, first, notice };
}
