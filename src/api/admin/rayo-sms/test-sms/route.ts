import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { rayoSmsSimulates } from "../../../../lib/clients";
import { createSms } from "../../../../lib/create-sms";
import { exampleText } from "../../../../lib/example-text";
import type { TestSmsBody } from "../../../body-schemas";

/** Sends a text with example values to one mobile number. */
export async function POST(
  req: AuthenticatedMedusaRequest<TestSmsBody>,
  res: MedusaResponse,
): Promise<void> {
  const { message, language, text, to } = req.validatedBody;
  const example = exampleText(message, language, text);
  await createSms(req.scope, { to, template: `order-${message}-test`, content: { text: example } });
  res.json({ simulated: rayoSmsSimulates(req.scope) });
}
