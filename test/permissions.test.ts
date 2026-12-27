import type { MiddlewareRoute } from "@medusajs/framework/http";
import { describe, expect, it, vi } from "vitest";
import middlewares from "../src/api/middlewares";

// Medusa checks the permissions only in stores with roles, so this looks at what each route asks for.
vi.mock("@medusajs/framework/http", async (original) => ({
  ...(await original<typeof import("@medusajs/framework/http")>()),
  authorize: ({ resource, operation }: { resource: string; operation: string }) =>
    `${resource}:${operation}`,
}));

function permissionsOf(method: string, path: string): unknown[] {
  return (middlewares.routes as MiddlewareRoute[])
    .filter(({ matcher, methods }) => {
      const pattern = String(matcher).replace("*", ".+").replace(/:\w+/g, "[^/]+");
      return (
        new RegExp(`^${pattern}$`).test(path) &&
        (!methods || (methods as string[]).includes(method))
      );
    })
    .flatMap(({ middlewares = [] }) => middlewares as unknown[])
    .filter((middleware) => typeof middleware === "string");
}

const READ = "notification:read";

describe("the permissions of the admin routes, in a store with roles", () => {
  it.each([
    ["GET", "messages", [READ]],
    ["GET", "balance", [READ]],
    ["GET", "settings", [READ]],
    ["POST", "preview", [READ]],
    ["POST", "settings/general", [READ, "store:update"]],
    ["DELETE", "settings/general", [READ, "store:update"]],
    ["GET", "senders", [READ]],
    ["POST", "settings/sender", [READ, "store:update"]],
    ["DELETE", "settings/sender", [READ, "store:update"]],
    ["POST", "settings/messages/placed", [READ, "store:update"]],
    ["DELETE", "settings/messages/placed", [READ, "store:update"]],
    ["POST", "test-sms", [READ, "notification:create"]],
    ["GET", "sending", [READ]],
    ["POST", "cost", [READ]],
    ["POST", "messages", [READ, "notification:create"]],
    ["POST", "messages/noti_1/cancel", [READ, "notification:create"]],
    ["GET", "orders/order_1/recipient", [READ, "order:read"]],
    ["GET", "customers/cus_1/recipient", [READ, "customer:read"]],
  ])("%s %s", (method, path, permissions) => {
    expect(permissionsOf(method, `/admin/rayo-sms/${path}`)).toEqual(permissions);
  });
});
