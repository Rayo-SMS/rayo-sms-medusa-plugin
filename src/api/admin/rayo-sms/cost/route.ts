import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { costOf } from "../../../../lib/cost";
import type { CostBody } from "../../../body-schemas";

/** Returns how long a text is and what it costs. Nothing is sent or saved. */
export async function POST(
  req: AuthenticatedMedusaRequest<CostBody>,
  res: MedusaResponse,
): Promise<void> {
  const { text, to } = req.validatedBody;
  res.json(await costOf(req.scope, text, to));
}
