import {
  authorize,
  defineMiddlewares,
  type MiddlewareFunction,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import { PolicyOperation } from "@medusajs/framework/utils";
import { generalSettingsBody, messageSettingsBody, previewBody, testSmsBody } from "./body-schemas";
import { listSmsQuery } from "./query-schemas";

const mayReadNotifications = authorize({
  resource: "notification",
  operation: PolicyOperation.read,
}) as MiddlewareFunction;

// The settings decide what the store sends, so reading its SMS is not enough to change them.
const mayChangeSettings = authorize({
  resource: "store",
  operation: PolicyOperation.update,
}) as MiddlewareFunction;

const maySend = authorize({
  resource: "notification",
  operation: PolicyOperation.create,
}) as MiddlewareFunction;

export default defineMiddlewares({
  routes: [
    {
      matcher: "/hooks/rayo-sms/delivery-status",
      methods: ["POST"],
      // The signature covers the body exactly as it arrived.
      bodyParser: { preserveRawBody: true, sizeLimit: "10kb" },
    },
    {
      // The SMS are notifications, so in a store with roles they need the same permission.
      matcher: "/admin/rayo-sms/*",
      middlewares: [mayReadNotifications],
    },
    {
      matcher: "/admin/rayo-sms/messages",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(listSmsQuery, {})],
    },
    {
      matcher: "/admin/rayo-sms/settings/*",
      methods: ["POST", "DELETE"],
      middlewares: [mayChangeSettings],
    },
    {
      matcher: "/admin/rayo-sms/settings/general",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(generalSettingsBody)],
    },
    {
      matcher: "/admin/rayo-sms/settings/messages/:message",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(messageSettingsBody)],
    },
    {
      matcher: "/admin/rayo-sms/preview",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(previewBody)],
    },
    {
      matcher: "/admin/rayo-sms/test-sms",
      methods: ["POST"],
      middlewares: [maySend, validateAndTransformBody(testSmsBody)],
    },
  ],
});
