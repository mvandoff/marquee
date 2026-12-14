// How the API's tests call a loader or an action: directly, with a Request, the way the server
// does, and with its JSON answer read back. Only tests import this.

import { expect } from "bun:test";

export type Reply = {
  status: number;
  headers: Headers;
  /** The JSON it answered with. */
  body: any;
};

type Asked = {
  /** The route's params, as its address gives them. */
  params?: Record<string, string>;
  /** Sent as JSON, or as it is when it is a string. */
  body?: unknown;
};

/** Calls a loader or action at `path` with a request made with `method`, and reads its answer. */
export async function send(
  handler: (args: never) => unknown,
  method: string,
  path: string,
  { params = {}, body }: Asked = {},
): Promise<Reply> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
    init.headers = { "Content-Type": "application/json" };
  }
  const request = new Request(`http://localhost${path}`, init);

  const response = await handler({ params, request, context: {} } as never);
  if (!(response instanceof Response)) throw new Error(`Expected a Response from ${method} ${path}.`);
  expect(response.headers.get("Content-Type")).toStartWith("application/json");
  return { status: response.status, headers: response.headers, body: await response.json() };
}
