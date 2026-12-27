import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

interface RecordedRequest {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown>;
}

interface Answer {
  status: number;
  body: unknown;
}

/** The API's answer to a send that it accepted, with the id of the request. */
export function acceptedAs(smsServerRequestId: string): Answer {
  return {
    status: 200,
    body: {
      result: {
        username: "shop",
        resultCode: "1",
        resultDescription: "SUCCESS",
        clientRequestId: null,
        smsServerRequestId,
        smsRequestScheduleId: null,
      },
    },
  };
}

/** The API's answer to an SMS for later, with the id of its schedule. */
export function scheduledAs(smsRequestScheduleId: string): Answer {
  return {
    status: 200,
    body: {
      result: {
        username: "shop",
        resultCode: "1",
        resultDescription: "SUCCESS",
        clientRequestId: null,
        smsServerRequestId: null,
        smsRequestScheduleId,
      },
    },
  };
}

/** The API's answer with the sender ids that an SMS can be sent from. */
export function usableSenderIds(...labels: string[]): Answer {
  const senderIds = labels.map((label, index) => ({
    id: `sender-id-${index + 1}`,
    label,
    type: label.startsWith("+") ? "mobile_number" : "text",
    usable: true,
    active: true,
    confirmationState: "confirmed",
    createdAtUtc: "2026-12-01T10:00:00Z",
    createdAtInUserTimeZone: "2026-12-01T12:00:00+02:00",
  }));
  return {
    status: 200,
    body: {
      requestId: "request-1",
      senderIds,
      pagination: { limit: 100, sort: "asc", hasMore: false, nextCursor: null },
    },
  };
}

export const ACCEPTED = acceptedAs("sms-request-1");

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One wrong id is enough for the real API to refuse the whole list. */
const NOT_UUIDS: Answer = {
  status: 422,
  body: { error: "smsServerRequestId must be a comma-separated list of UUIDs" },
};

/** A local stand-in for the Rayo SMS API, so that tests never send an SMS. */
export async function startFakeApi() {
  const requests: RecordedRequest[] = [];
  let answer: Answer | "hang up" = ACCEPTED;
  const answersByPath = new Map<string, Answer>();

  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => (text += chunk.toString()));
    request.on("end", () => {
      requests.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      });
      if (answer === "hang up") {
        request.socket.destroy();
        return;
      }
      const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
      const requestIds = searchParams.get("smsServerRequestId")?.split(",") ?? [];
      const { status, body } = requestIds.every((id) => UUID.test(id))
        ? (answersByPath.get(pathname) ?? answer)
        : NOT_UUIDS;
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(typeof body === "string" ? body : JSON.stringify(body));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    answerWith(next: Answer | "hang up") {
      answer = next;
    },
    /** Answers one path, such as `/v1/messages`, in its own way. */
    answerPathWith(path: string, next: Answer) {
      answersByPath.set(path, next);
    },
    reset() {
      requests.length = 0;
      answersByPath.clear();
      answer = ACCEPTED;
    },
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}
