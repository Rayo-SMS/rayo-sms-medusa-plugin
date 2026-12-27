import { Alert } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { useSenders } from "../lib/senders";

/** Warns when no SMS can be sent from the default sender, and shows nothing otherwise. */
export function SenderAlert() {
  const { data } = useSenders();
  if (data?.is_default_usable !== false || !data.default_sender) return null;
  return (
    <Alert variant="warning">
      {`The default sender, '${data.default_sender}', is not active and confirmed in your Rayo SMS account, so SMS from it are not sent. `}
      <Link
        to="/settings/rayo-sms"
        className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
      >
        Choose another
      </Link>
    </Alert>
  );
}
