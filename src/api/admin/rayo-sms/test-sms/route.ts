import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { rayoSmsChannel, rayoSmsSimulates } from "../../../../lib/clients";
import { exampleText } from "../../../../lib/example-text";
import type { TestSmsBody } from "../../../body-schemas";

/** Sends a text with example values to one mobile number. */
export async function POST(
  req: AuthenticatedMedusaRequest<TestSmsBody>,
  res: MedusaResponse,
): Promise<void> {
  const { message, language, text, to } = req.validatedBody;
  const example = exampleText(message, language, text);
  const channel = rayoSmsChannel(req.scope);
  if (!channel) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The Rayo SMS provider is not set up.");
  }

  try {
    await req.scope.resolve(Modules.NOTIFICATION).createNotifications({
      to: to.trim(),
      channel,
      template: `order-${message}-test`,
      content: { text: example },
    });
  } catch (error) {
    // Medusa puts a line with the notification's id before the provider's own words.
    const reason = (error as Error).message.split("\n").slice(1).join(" ").trim();
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      reason || "The store could not send the test SMS. Its log has the reason.",
    );
  }
  res.json({ simulated: rayoSmsSimulates(req.scope) });
}
