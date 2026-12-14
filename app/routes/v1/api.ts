// What every route of the JSON API shares: its answers, the one shape of its errors, and reading a
// request's body. Each route is a thin wrapper over the booking service (app/booking): it reads
// the request, asks the service, and says what the service answered as a status and JSON.

import type { Checkout } from "~/booking/checkout";

/**
 * Runs a route's work and answers with what it returns. A Response it throws is the answer too,
 * which is how reading the body refuses a bad one. Anything else thrown is a 500, in the same shape.
 */
export async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    console.error(thrown);
    return fail(500, "server-error", "Something went wrong on our side. Try again.");
  }
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

/**
 * An error, in the one shape every error of the API has: `error`, a code a program can match;
 * `message`, a sentence a person can read; and whatever else says more about it.
 */
export function fail(
  status: number,
  error: string,
  message: string,
  details: Record<string, unknown> = {},
  headers?: HeadersInit,
): Response {
  return Response.json({ error, message, ...details }, { status, headers });
}

export function notFound(message: string): Response {
  return fail(404, "not-found", message);
}

/** A method the address doesn't take: 405, with the methods it does. */
export function methodNotAllowed(allow: "GET" | "POST"): Response {
  return fail(405, "method-not-allowed", `This address takes ${allow} only.`, {}, { Allow: allow });
}

function badRequest(message: string): Response {
  return fail(400, "bad-request", message);
}

export type Body = Record<string, unknown>;

/** The request's body, which must be a JSON object. Throws a 400 for anything else. */
export async function readBody(request: Request): Promise<Body> {
  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    throw badRequest("The body is not JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("The body must be a JSON object.");
  return body as Body;
}

/** A field that must be there, as a string. Throws a 400 when it isn't. */
export function text(body: Body, name: string): string {
  const value = body[name];
  if (typeof value !== "string") throw badRequest(`"${name}" must be a string.`);
  return value;
}

/** A field that may be left out, which is the same as leaving it empty, or given as a string. Throws a 400 for anything else. */
export function optionalText(body: Body, name: string): string {
  return body[name] === undefined ? "" : text(body, name);
}

/** A field that must be a list of strings. Throws a 400 when it isn't. */
export function texts(body: Body, name: string): string[] {
  const value = body[name];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw badRequest(`"${name}" must be a list of strings.`);
  }
  return value;
}

/** How a booking stands, in the database's own word for it. */
export function statusWord(state: Checkout["state"]): "Held" | "Confirmed" | "Cancelled" | "Expired" {
  const words = { held: "Held", confirmed: "Confirmed", cancelled: "Cancelled", expired: "Expired" } as const;
  return words[state];
}

/** Seat ids as a sentence: "F7", "F7 and F8", "F7, F8 and F9". */
export function seatList(seats: string[]): string {
  return seats.length < 2 ? seats.join("") : `${seats.slice(0, -1).join(", ")} and ${seats.at(-1)}`;
}
