import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { RayoSmsApiError, RayoSmsError } from "@rayo-sms/sdk";
import { rayoSmsClients } from "../../../../../../lib/clients";
import { findSms } from "../../../../../../lib/sms-query";
import { RAYO_SMS_MODULE } from "../../../../../../modules/rayo-sms";
import type { RayoSmsModuleService } from "../../../../../../modules/rayo-sms/service";

/** Cancels a scheduled SMS that has not gone out yet. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  const clients = rayoSmsClients(req.scope, { maxRetries: 0 });
  const sms = await findSms(req.scope, [...clients.keys()], req.params.id!);
  if (!sms) throw new MedusaError(MedusaError.Types.NOT_FOUND, "There is no such SMS.");

  if (sms.status !== "canceled") {
    // Rayo SMS may start it a little after its time, so "accepted" can still be in time.
    if (!sms.schedule_id || !["scheduled", "accepted"].includes(sms.status)) throw tooLate();
    try {
      await clients.get(sms.provider_id)!.deleteSchedule(sms.schedule_id);
    } catch (error) {
      if (!(error instanceof RayoSmsError)) throw error;
      const status = error instanceof RayoSmsApiError ? error.status : undefined;
      if (status === 422) throw tooLate();
      // It may be gone since an earlier try whose answer was lost, or from the web application.
      if (status !== 404) {
        req.scope
          .resolve(ContainerRegistrationKeys.LOGGER)
          .warn(`Rayo SMS: could not cancel the scheduled SMS ${sms.id}. ${error.message}`);
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Rayo SMS did not confirm it, so the SMS may still go out. Try again.",
        );
      }
    }
    await req.scope.resolve<RayoSmsModuleService>(RAYO_SMS_MODULE).markAsCanceled(sms.id);
  }
  res.json({ id: sms.id, status: "canceled" });
}

function tooLate(): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    "It is too late to cancel this SMS: Rayo SMS has already sent it, or tried to.",
  );
}
