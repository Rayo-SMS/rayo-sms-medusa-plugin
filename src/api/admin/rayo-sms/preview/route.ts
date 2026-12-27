import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { costOf } from "../../../../lib/cost";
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

  res.json({ text: example, problem: null, ...(await costOf(req.scope, example, to)) });
}
