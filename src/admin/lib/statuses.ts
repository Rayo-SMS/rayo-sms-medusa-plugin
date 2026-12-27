import type { Sms } from "./api";

export interface StatusView {
  label: string;
  color: "green" | "red" | "orange" | "blue" | "purple" | "grey";
  /** What the label alone does not say. */
  hint?: string;
}

const IN_PROGRESS: StatusView = { label: "In progress", color: "grey" };
const NOT_SENT: StatusView = { label: "Not sent", color: "red" };

const VIEWS: Record<string, StatusView> = {
  delivered: { label: "Delivered", color: "green" },
  sent: { label: "Sent", color: "blue", hint: "Waiting for the delivery report." },
  not_delivered: { label: "Not delivered", color: "red" },
  unknown_delivery: {
    label: "Unknown",
    color: "orange",
    hint: "It was sent, but no delivery report arrived.",
  },
  failure: NOT_SENT,
  processing_error: NOT_SENT,
  send_failed: {
    label: "Send failed",
    color: "red",
    hint: "The store got no confirmation from Rayo SMS. The store's log has the reason.",
  },
  no_sms: {
    label: "Not sent",
    color: "red",
    hint:
      "Rayo SMS accepted the request but sent nothing. It does not send the same text to the " +
      "same number twice within 6 hours.",
  },
  accepted: {
    label: "Accepted",
    color: "grey",
    hint: "Rayo SMS accepted it. Its status is not known yet.",
  },
  scheduled: {
    label: "Scheduled",
    color: "purple",
    hint: "It goes out at this time, or up to 5 minutes later.",
  },
  canceled: { label: "Canceled", color: "grey", hint: "It was canceled before it went out." },
  pending: IN_PROGRESS,
  new: IN_PROGRESS,
  temp_locked: IN_PROGRESS,
  error: { ...IN_PROGRESS, hint: "There was a temporary error. Rayo SMS tries again." },
};

/** Returns how to show the status of an SMS, also one that a later version of the API may add. */
export function statusView({ status, send_at }: Pick<Sms, "status" | "send_at">): StatusView {
  if (status === "no_sms" && send_at) {
    return {
      ...NOT_SENT,
      hint:
        "Rayo SMS sent nothing at the scheduled time. Someone may have canceled it in the Rayo " +
        "SMS web application.",
    };
  }
  return VIEWS[status] ?? { label: status, color: "grey" };
}

/** The choices of the status filter, each with the statuses that it stands for. */
export const STATUS_FILTERS = [
  { label: "Delivered", value: "delivered" },
  { label: "Sent", value: "sent" },
  { label: "Not delivered", value: "not_delivered" },
  { label: "Unknown", value: "unknown_delivery" },
  { label: "Not sent or failed", value: "failure,processing_error,send_failed" },
  { label: "Scheduled", value: "scheduled" },
  { label: "Canceled", value: "canceled" },
  { label: "No status", value: "accepted,pending" },
];
