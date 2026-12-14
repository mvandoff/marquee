// Checkout's loader and action, called the way the server calls them, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import type { HoldResult } from "~/booking/checkout";
import { cancelHold, confirmBooking, createHold } from "~/booking/checkout.server";
import { activeSeats, addShowtimes, count, endHoldIn, everything, PAYMENT, runOut, stored } from "~/booking/testing";
import { getTicket } from "~/booking/tickets.server";
import { emptyTestDatabase } from "../../../db/testing";
import { call, type Answer } from "../testing";
import { action, headers, loader } from "./checkout";

const MATINEE = "broad-street-1218-2-1345";
const PICKER = `/showings/${MATINEE}`;
const NO_SUCH_BOOKING = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

/** A hold on seats of the matinee, and its booking's id. */
async function hold(seats = ["F7", "F8"]): Promise<string> {
  const result: HoldResult = await createHold(MATINEE, seats);
  if (result.state !== "held") throw new Error(`Expected a hold on ${seats}, got ${result.state}.`);
  return result.bookingId;
}

/** A booking paid for, and its ticket's code. */
async function pay(bookingId: string): Promise<string> {
  const paid = await confirmBooking(bookingId, PAYMENT);
  if (paid.state !== "confirmed") throw new Error(paid.state);
  return paid.code;
}

const open = (bookingId: string) => call(loader, `/checkout/${bookingId}`, { params: { bookingId } });
const post = (bookingId: string, form: Record<string, string>) =>
  call(action, `/checkout/${bookingId}`, { params: { bookingId }, form });

/** The booking a redirect to checkout leads to. */
function bookingOf(answer: Answer): string {
  const id = /^\/checkout\/([0-9a-f-]{36})$/.exec(answer.location ?? "")?.[1];
  if (!id) throw new Error(`Expected a redirect to checkout, got ${answer.status} to ${answer.location}.`);
  return id;
}

describe("opening checkout", () => {
  test("is the hold, with the time left by the database's clock", async () => {
    const bookingId = await hold();
    await endHoldIn(bookingId, 90);

    const { status, data } = await open(bookingId);

    expect(status).toBe(200);
    expect(data).toMatchObject({ bookingId, order: { showing: { id: MATINEE }, total: 2500 } });
    expect(data.order.seats.map((seat: { id: string }) => seat.id)).toEqual(["F7", "F8"]);
    expect(data.secondsLeft).toBeGreaterThanOrEqual(89);
    expect(data.secondsLeft).toBeLessThanOrEqual(90);
  });

  test("is a 404 for an id no booking has, and for anything that isn't an id", async () => {
    expect(await open(NO_SUCH_BOOKING)).toMatchObject({ status: 404, data: { kind: "page" } });
    expect(await open("nope")).toMatchObject({ status: 404, data: { kind: "page" } });
  });

  test("goes to the ticket once the booking is paid for", async () => {
    const bookingId = await hold();
    const code = await pay(bookingId);
    expect(await open(bookingId)).toMatchObject({ status: 302, location: `/tickets/${code}` });
  });

  test("goes back to the picker, with its seats chosen, once the customer has given them up", async () => {
    const bookingId = await hold();
    await cancelHold(bookingId);
    expect(await open(bookingId)).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F8` });
  });

  test("is the ended hold, no time left, when it ran out and its seats are still free", async () => {
    const bookingId = await hold();
    await runOut(bookingId);

    const { status, data } = await open(bookingId);

    expect(status).toBe(200);
    expect(data).toMatchObject({ bookingId, secondsLeft: 0, order: { showing: { id: MATINEE, taken: [] } } });
  });

  test("goes back to the picker, naming the seats that went, when the hold ran out and someone took them", async () => {
    const bookingId = await hold();
    await runOut(bookingId);
    await hold(["F8"]);
    expect(await open(bookingId)).toMatchObject({ status: 302, location: `${PICKER}?seats=F7&taken=F8` });
  });
});

describe("paying", () => {
  const card = { name: PAYMENT.name, email: PAYMENT.email, card: PAYMENT.card, expiry: PAYMENT.expiry, securityCode: PAYMENT.securityCode };

  test("confirms the booking and goes to its ticket", async () => {
    const bookingId = await hold();

    const answer = await post(bookingId, card);

    expect(answer.status).toBe(302);
    const code = /^\/tickets\/(.+)$/.exec(answer.location ?? "")?.[1];
    expect(await stored(bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" }, code });
    expect(await getTicket(code!)).toMatchObject({ name: PAYMENT.name, paid: 2500, cardEnding: "4242" });
  });

  test("sends a form with mistakes back with what was wrong and what was typed, and leaves the hold standing", async () => {
    const bookingId = await hold();
    const before = await everything();
    const typed = { ...card, email: "alex.morgan@example", securityCode: "" };

    const answer = await post(bookingId, typed);

    // An ordinary answer, not a 4xx: a mistake in a field is part of the form working.
    expect(answer.status).toBe(200);
    expect(Object.keys(answer.data.errors)).toEqual(["email", "securityCode"]);
    expect(answer.data.values).toEqual(typed);
    expect(await everything()).toBe(before);
  });

  test("answers 409 when the hold ran out first, sells nothing, and sends nothing typed back", async () => {
    const bookingId = await hold();
    await runOut(bookingId);
    const before = await everything();

    const answer = await post(bookingId, card);

    expect(answer).toMatchObject({ status: 409, data: { expired: true } });
    expect(JSON.stringify(answer.data)).not.toContain("4242");
    expect(await everything()).toBe(before);
    expect(await activeSeats(MATINEE)).toEqual({ F7: bookingId, F8: bookingId });
    expect(await stored(bookingId)).toMatchObject({ code: null, live: false });
  });

  test("pressed again, or in a second tab, goes to the ticket it already has", async () => {
    const bookingId = await hold();
    const first = await post(bookingId, card);
    const again = await post(bookingId, card);
    const empty = await post(bookingId, { ...card, name: "Someone Else" });

    expect(again.location).toBe(first.location);
    expect(empty.location).toBe(first.location);
    expect(await count("bookings")).toBe(1);
    expect(await getTicket(first.location!.slice("/tickets/".length))).toMatchObject({ name: PAYMENT.name });
  });

  test("goes back to the picker when the seats had been given up, in another tab", async () => {
    const bookingId = await hold();
    await cancelHold(bookingId);
    expect(await post(bookingId, card)).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F8` });
    expect(await stored(bookingId)).toMatchObject({ booking: "Cancelled", code: null });
  });

  test("is a 404 for a booking there isn't", async () => {
    expect(await post(NO_SUCH_BOOKING, card)).toMatchObject({ status: 404, data: { kind: "page" } });
    expect(await post("nope", card)).toMatchObject({ status: 404, data: { kind: "page" } });
  });
});

describe("holding the seats again", () => {
  const again = { intent: "hold-again" };

  test("holds them afresh once the hold has run out, and goes to checkout on the new booking", async () => {
    const old = await hold();
    await runOut(old);

    const answer = await post(old, again);

    const fresh = bookingOf(answer);
    expect(fresh).not.toBe(old);
    expect(await activeSeats(MATINEE)).toEqual({ F7: fresh, F8: fresh });
    expect((await open(fresh)).data.secondsLeft).toBeGreaterThanOrEqual(599);
    expect(answer.cookies[0]).toStartWith(`hold-${MATINEE}=${fresh};`);
    expect(answer.cookies[0]).not.toContain("Secure");
  });

  test("makes the new hold's cookie Secure when the browser came over HTTPS", async () => {
    const old = await hold();
    await runOut(old);

    const answer = await call(action, `/checkout/${old}`, {
      params: { bookingId: old },
      form: again,
      headers: { "X-Forwarded-Proto": "https" },
    });

    expect(answer.cookies[0]).toStartWith(`hold-${MATINEE}=${bookingOf(answer)};`);
    expect(answer.cookies[0]).toEndWith("; Secure");
  });

  test("goes to the picker, naming the seats that went, when someone took them in the meantime", async () => {
    const old = await hold();
    await runOut(old);
    const other = await hold(["F8"]);

    expect(await post(old, again)).toMatchObject({ status: 302, location: `${PICKER}?seats=F7&taken=F8`, cookies: [] });

    expect(await activeSeats(MATINEE)).toEqual({ F8: other });
  });

  test("is not refused its own seats when the page's clock ran out a moment before the database's", async () => {
    const old = await hold();
    await endHoldIn(old, 2);

    const fresh = bookingOf(await post(old, again));

    expect(await stored(old)).toMatchObject({ booking: "Cancelled" });
    expect(await activeSeats(MATINEE)).toEqual({ F7: fresh, F8: fresh });
  });

  test("goes to the ticket when the booking was paid for, in another tab", async () => {
    const old = await hold();
    const code = await pay(old);
    expect(await post(old, again)).toMatchObject({ status: 302, location: `/tickets/${code}` });
    expect(await count("bookings")).toBe(1);
  });

  test("is a 404 for a booking there isn't", async () => {
    expect(await post(NO_SUCH_BOOKING, again)).toMatchObject({ status: 404, data: { kind: "page" } });
  });
});

describe("changing seats", () => {
  const change = { intent: "change-seats" };

  test("gives the hold up, so the seats are on sale at once, and goes to the picker with them chosen", async () => {
    const bookingId = await hold();

    const answer = await post(bookingId, change);

    expect(answer).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F8` });
    expect(await stored(bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" } });
    expect(await activeSeats(MATINEE)).toEqual({});
  });

  test("pressed again, or after the hold ran out, goes to the picker all the same", async () => {
    const cancelled = await hold();
    await post(cancelled, change);
    expect(await post(cancelled, change)).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F8` });

    const ranOut = await hold(["A3"]);
    await runOut(ranOut);
    expect(await post(ranOut, change)).toMatchObject({ status: 302, location: `${PICKER}?seats=A3` });
  });

  test("leaves a paid booking as it is, and goes to its ticket", async () => {
    const bookingId = await hold();
    const code = await pay(bookingId);
    expect(await post(bookingId, change)).toMatchObject({ status: 302, location: `/tickets/${code}` });
    expect(await stored(bookingId)).toMatchObject({ booking: "Confirmed" });
  });

  test("is a 404 for a booking there isn't", async () => {
    expect(await post(NO_SUCH_BOOKING, change)).toMatchObject({ status: 404, data: { kind: "page" } });
  });
});

test("checkout is never kept by a shared cache: it is one booking's hold and payment form", () => {
  expect(new Headers(headers()).get("Cache-Control")).toBe("private, no-store");
});
