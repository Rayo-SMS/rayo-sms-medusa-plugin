import {
  authorize,
  defineMiddlewares,
  type MiddlewareFunction,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import { PolicyOperation } from "@medusajs/framework/utils";
import { listSmsQuery } from "./query-schemas";

const mayReadNotifications = authorize({
  resource: "notification",
  operation: PolicyOperation.read,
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
  ],
});
