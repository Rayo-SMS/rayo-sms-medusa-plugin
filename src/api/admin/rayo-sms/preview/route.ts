import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { RayoSmsApiError, RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../../../../lib/clients";
import { exampleText } from "../../../../lib/example-text";
import type { PreviewBody } from "../../../body-schemas";

/** Shows a text with example values, and what it costs. Nothing is sent or saved. */
export async function POST(
  req: AuthenticatedMedusaRequest<PreviewBody>,
  res: MedusaResponse,
): Promise<void> {
  const { message, language, text, to } = req.validatedBody;
  let example: string;
  try {
    example = exampleText(message, language, text);
  } catch (error) {
    // An admin is still typing, so a wrong text is an answer here and not a failure.
    if (!(error instanceof MedusaError)) throw error;
    res.json({ text: null, problem: error.message, cost: null, cost_problem: null });
    return;
  }

  // The admin waits for it, and can go on without the cost.
  const [client] = rayoSmsClients(req.scope, { timeoutMs: 5_000, maxRetries: 0 }).values();
  let cost: object | null = null;
  let costProblem: string | null = client ? null : "The Rayo SMS provider is not set up.";
  try {
    if (client) {
      const { characters, parts, credits, encoding } = await client.previewSms({
        smsBody: example,
        ...(to && { toMobileNumber: to }),
      });
      cost = { characters, parts, credits, encoding };
    }
  } catch (error) {
    if (!(error instanceof RayoSmsError)) throw error;
    const isAnswer = error instanceof RayoSmsApiError && error.status < 500;
    costProblem = isAnswer
      ? `Rayo SMS answered: ${error.error ?? error.status}`
      : "Rayo SMS did not answer.";
    // The message can have the number in it.
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Rayo SMS: could not get the cost of a text. ${isAnswer ? error.status : error.name}`);
  }
  res.json({ text: example, problem: null, cost, cost_problem: costProblem });
}
