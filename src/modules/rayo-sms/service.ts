import type { Context } from "@medusajs/framework/types";
import {
  generateEntityId,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { EntityManager } from "@medusajs/framework/mikro-orm/knex";
import { FINAL_DELIVERY_STATUSES, verifyCallbackSignature } from "@rayo-sms/sdk";
import { RayoSmsDelivery } from "./models/rayo-sms-delivery";
import { RayoSmsSchedule } from "./models/rayo-sms-schedule";
import { RayoSmsSetting } from "./models/rayo-sms-setting";
import {
  activeMessages,
  checkOrderMessagesOption,
  describe,
  type GeneralSettings,
  generalProblem,
  isOrderMessage,
  type MessageSettings,
  messageProblem,
  ORDER_MESSAGES,
  type OrderMessage,
  type OrderMessages,
  type OrderSettings,
  orderSettingsOf,
  type SavedSettings,
} from "./order-messages";
import {
  lowCreditThresholdOf,
  sendFromAdminOf,
  signingSecretsOf,
  type RayoSmsPluginOptions,
} from "./options";

export interface DeliveryUpdate {
  message_id: string;
  request_id: string | null;
  notification_id: string;
  status: string;
  error_description: string | null;
  status_updated_at: Date;
}

/** The parts of a callback request that its signature covers. */
export interface CallbackRequest {
  headers: Record<string, string | string[] | undefined>;
  path: string;
  rawBody: string;
}

/** Every Rayo SMS business has a header of its own, such as `X-app-rayosms-com-Signature`. */
export const SIGNATURE_HEADER = /^x-[a-z0-9-]+-signature$/;

const FINAL = FINAL_DELIVERY_STATUSES.map(() => "?").join(", ");

export class RayoSmsModuleService extends MedusaService({
  RayoSmsDelivery,
  RayoSmsSchedule,
  RayoSmsSetting,
}) {
  private readonly signingSecrets: string[];
  private readonly lowCreditThreshold: number;
  private readonly sendFromAdmin: boolean;
  private readonly pluginOptions: RayoSmsPluginOptions | undefined;

  constructor(dependencies: Record<string, unknown>, options?: RayoSmsPluginOptions) {
    super(...arguments);
    this.signingSecrets = signingSecretsOf(options);
    this.lowCreditThreshold = lowCreditThresholdOf(options);
    this.sendFromAdmin = sendFromAdminOf(options);
    checkOrderMessagesOption(options);
    this.pluginOptions = options;
  }

  /** Whether the store is set up to take delivery status callbacks. */
  async takesCallbacks(): Promise<boolean> {
    return this.signingSecrets.length > 0;
  }

  /** The number of credits below which the admin warns. */
  async getLowCreditThreshold(): Promise<number> {
    return this.lowCreditThreshold;
  }

  /** Whether admin users may write and send SMS. */
  async canSendFromAdmin(): Promise<boolean> {
    return this.sendFromAdmin;
  }

  /** Remembers that a scheduled SMS was canceled. */
  @InjectManager()
  async markAsCanceled(
    notificationId: string,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<void> {
    await this.markAsCanceled_(notificationId, context);
  }

  @InjectTransactionManager()
  protected async markAsCanceled_(
    notificationId: string,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<void> {
    await context.transactionManager!.execute(
      `INSERT INTO rayo_sms_schedule AS schedule (id, notification_id, canceled_at)
       VALUES (?, ?, now())
       ON CONFLICT (notification_id) WHERE deleted_at IS NULL
       DO UPDATE SET canceled_at = COALESCE(schedule.canceled_at, now()), updated_at = now()`,
      [generateEntityId(undefined, "rsmssch"), notificationId],
    );
  }

  /** The order messages that are on, with their texts. */
  async getOrderMessages(): Promise<OrderMessages> {
    return activeMessages((await this.getOrderSettings()).settings);
  }

  /**
   * The settings of the order messages: what was saved on the settings page, and for the rest what
   * `medusa-config.ts` has.
   */
  async getOrderSettings(): Promise<{
    settings: OrderSettings;
    /** The keys that were saved on the page. */
    saved: string[];
    /** The keys that `medusa-config.ts` has too. */
    configured: string[];
  }> {
    const saved = await this.savedSettings();
    const { language, teamNumbers, ...messages } = this.pluginOptions?.orderMessages ?? {};
    return {
      settings: orderSettingsOf(this.pluginOptions, saved),
      saved: Object.keys(saved),
      configured: [
        ...(language !== undefined || teamNumbers !== undefined ? ["general"] : []),
        ...Object.keys(messages),
      ],
    };
  }

  /** Saves a message, or with `undefined` goes back to what `medusa-config.ts` has. */
  async saveOrderMessage(message: OrderMessage, value: MessageSettings | undefined): Promise<void> {
    const { general, messages } = orderSettingsOf(this.pluginOptions, {
      ...(await this.savedSettings()),
      [message]: value,
    });
    const problem =
      messages[message].enabled && messageProblem(message, messages[message], general);
    if (problem) throw new MedusaError(MedusaError.Types.INVALID_DATA, describe(problem));
    await this.writeSetting(message, value);
  }

  /** Saves the shared settings, or with `undefined` goes back to what `medusa-config.ts` has. */
  async saveGeneralSettings(value: GeneralSettings | undefined): Promise<void> {
    const { general, messages } = orderSettingsOf(this.pluginOptions, {
      ...(await this.savedSettings()),
      general: value,
    });
    const problem = generalProblem(general);
    if (problem) throw new MedusaError(MedusaError.Types.INVALID_DATA, describe(problem));
    // A message that is on must not stop because of a change elsewhere.
    for (const message of ORDER_MESSAGES) {
      const broken =
        messages[message].enabled && messageProblem(message, messages[message], general);
      if (broken) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `The message '${message}' is on and would stop. ${describe(broken)}`,
        );
      }
    }
    await this.writeSetting("general", value);
  }

  /** The default sender that was saved on the settings page, `undefined` when there is none. */
  async getSavedSender(): Promise<string | undefined> {
    const [row] = await this.listRayoSmsSettings({ key: "sender" }, { select: ["value"], take: 1 });
    return (row?.value as { sender: string } | undefined)?.sender;
  }

  /** Saves the default sender, or with `undefined` goes back to what `medusa-config.ts` has. */
  async saveSender(sender: string | undefined): Promise<void> {
    await this.writeSetting("sender", sender === undefined ? undefined : { sender });
  }

  private async savedSettings(): Promise<SavedSettings> {
    const rows = await this.listRayoSmsSettings({}, { select: ["key", "value"], take: 100 });
    return Object.fromEntries(
      rows
        .filter(({ key }) => key === "general" || isOrderMessage(key))
        .map(({ key, value }) => [key, value]),
    );
  }

  /** One statement, because two admins can save the same setting at the same time. */
  @InjectTransactionManager()
  protected async writeSetting(
    key: string,
    value: object | undefined,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<void> {
    if (!value) {
      await context.transactionManager!.execute("DELETE FROM rayo_sms_setting WHERE key = ?", [
        key,
      ]);
      return;
    }
    await context.transactionManager!.execute(
      `INSERT INTO rayo_sms_setting (id, key, value) VALUES (?, ?, ?::jsonb)
       ON CONFLICT (key) WHERE deleted_at IS NULL
       DO UPDATE SET value = excluded.value, updated_at = now()`,
      [generateEntityId(undefined, "rsmsset"), key, JSON.stringify(value)],
    );
  }

  /** Whether a callback comes from Rayo SMS, and was sent in the last minutes. */
  async isGenuine({ headers, path, rawBody }: CallbackRequest): Promise<boolean> {
    if (this.signingSecrets.length === 0) return false;
    const text = (name: string) => {
      const value = headers[name];
      return typeof value === "string" ? value : undefined;
    };
    for (const name of Object.keys(headers).filter((header) => SIGNATURE_HEADER.test(header))) {
      const genuine = await verifyCallbackSignature({
        signingSecret: this.signingSecrets,
        signature: text(name),
        contentType: text("content-type"),
        path,
        payload: rawBody,
        date: text("date"),
      });
      if (genuine) return true;
    }
    return false;
  }

  /**
   * Stores an SMS's status and, if it changed, calls `announce` before the change is committed.
   * When `announce` fails, the change is undone, so the API's next try announces it again.
   */
  @InjectManager()
  async recordStatus(
    update: DeliveryUpdate,
    announce: () => Promise<void>,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<void> {
    await this.recordStatus_(update, announce, context);
  }

  /**
   * Callbacks can arrive twice, at the same time or in the wrong order, so this is one statement
   * that only moves forward: a late "sent" must not hide a "delivered".
   */
  @InjectTransactionManager()
  protected async recordStatus_(
    update: DeliveryUpdate,
    announce: () => Promise<void>,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<void> {
    const rows = await context.transactionManager!.execute<{ id: string }[]>(
      `INSERT INTO rayo_sms_delivery AS delivery
         (id, message_id, request_id, notification_id, status, error_description, status_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (message_id) WHERE deleted_at IS NULL DO UPDATE SET
         status = excluded.status,
         error_description = excluded.error_description,
         status_updated_at = excluded.status_updated_at,
         updated_at = now()
       WHERE delivery.status <> excluded.status AND delivery.status_updated_at <= excluded.status_updated_at
         AND (excluded.status IN (${FINAL}) OR delivery.status NOT IN (${FINAL}))
       RETURNING id`,
      [
        generateEntityId(undefined, "rsmsd"),
        update.message_id,
        update.request_id,
        update.notification_id,
        update.status,
        update.error_description,
        update.status_updated_at,
        ...FINAL_DELIVERY_STATUSES,
        ...FINAL_DELIVERY_STATUSES,
      ],
    );
    if (rows.length === 0) return;
    // Rayo SMS has the text of an SMS that went out, and may mask it, so the store keeps no copy.
    await context.transactionManager!.execute(
      `UPDATE rayo_sms_schedule SET text = NULL, updated_at = now()
       WHERE notification_id = ? AND text IS NOT NULL`,
      [update.notification_id],
    );
    await announce();
  }
}
