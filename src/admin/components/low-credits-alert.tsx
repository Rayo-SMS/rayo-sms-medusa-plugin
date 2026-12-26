import { Alert } from "@medusajs/ui";
import { useBalance } from "../lib/api";
import { formatCredits } from "../lib/format-credits";

/** Warns when the account is about to run out of credits, and shows nothing otherwise. */
export function LowCreditsAlert() {
  const { data } = useBalance();
  if (!data?.is_low || data.credits === null) return null;
  return (
    <Alert variant="warning">
      {`Your Rayo SMS account has only ${formatCredits(data.credits)} left. Without credits, no SMS is sent.`}
    </Alert>
  );
}
