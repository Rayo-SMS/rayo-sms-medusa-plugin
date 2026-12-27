import { model } from "@medusajs/framework/utils";

/**
 * What was saved on the settings page. A key without a row has the value of `medusa-config.ts`, or
 * else the plugin's own.
 */
export const RayoSmsSetting = model.define("rayo_sms_setting", {
  id: model.id({ prefix: "rsmsset" }).primaryKey(),
  /** The name of an order message, `general` or `sender`. */
  key: model.text().unique(),
  value: model.json(),
});
