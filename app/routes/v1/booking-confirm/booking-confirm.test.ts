// POST /v1/bookings/:id/confirm, called the way the server calls it, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { cancelHold, confirmBooking, createHold } from "~/booking/checkout.server";
import { addShowtimes, everything, PAYMENT, runOut, stored } from "~/booking/testing";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./booking-confirm";

const MATINEE = "broad-street-1218-2-1345";
const NO_SUCH_BOOKING = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

async function hold(seats = ["F7", "F8"]): Promise<string> {
  const result = await createHold(MATINEE, seats);
  if (result.state !== "held") throw new Error(`Expected a hold on ${seats}, got ${result.state}.`);
  return result.bookingId;
}

const confirm = (id: string, body: unknown = PAYMENT) =>
  send(action, "POST", `/v1/bookings/${id}/confirm`, { params: { id }, body });

describe("POST /v1/bookings/:id/confirm", () => {
  test("confirms a hold that stands: the code, the seats, what was paid and when", async () => {
    const bookingId = await hold();

    const { status, body } = await confirm(bookingId);

    expect(status).toBe(200);
    expect(body).toEqual({
      bookingId,
      code: expect.any(String),
      status: "Confirmed",
      showtimeId: MATINEE,
      seats: ["F7", "F8"],
      paidCents: 2500,
      bookedAt: expect.any(String),
    });
    expect(await stored(bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" }, code: body.code });
  });

  test("is a 400 with what is wrong with each field, and leaves the hold as it was", async () => {
    const bookingId = await hold();
    const before = await everything();

    const reply = await confirm(bookingId, { ...PAYMENT, email: "alex.morgan@example", securityCode: "" });

    expect(reply).toMatchObject({ status: 400, body: { error: "invalid-payment" } });
    expect(Object.keys(reply.body.errors)).toEqual(["email", "securityCode"]);
    expect(await everything()).toBe(before);
  });

  test("counts a field left out as left empty", async () => {
    const bookingId = await hold();
    const { name, ...rest } = PAYMENT;
    const reply = await confirm(bookingId, rest);
    expect(reply).toMatchObject({ status: 400, body: { error: "invalid-payment" } });
    expect(Object.keys(reply.body.errors)).toEqual(["name"]);
  });

  test("is a 400 for a body that isn't JSON, or isn't the shape asked for", async () => {
    const bookingId = await hold();
    for (const body of ["{not json", "", "[]", "\"Alex\"", { ...PAYMENT, card: 4242424242424242 }]) {
      expect(await confirm(bookingId, body)).toMatchObject({ status: 400, body: { error: "bad-request" } });
    }
    expect(await stored(bookingId)).toMatchObject({ booking: "Held" });
  });

  test("is a 404 for an id no booking has, and for anything that isn't an id", async () => {
    expect(await confirm(NO_SUCH_BOOKING)).toMatchObject({ status: 404, body: { error: "not-found" } });
    expect(await confirm("nope")).toMatchObject({ status: 404, body: { error: "not-found" } });
  });

  test("is a 409 when the hold has run out, and sells nothing", async () => {
    const bookingId = await hold();
    await runOut(bookingId);
    expect(await confirm(bookingId)).toMatchObject({ status: 409, body: { error: "hold-expired" } });
    expect(await stored(bookingId)).toMatchObject({ booking: "Held", code: null });
  });

  test("is a 409 when the hold was cancelled, and sells nothing", async () => {
    const bookingId = await hold();
    await cancelHold(bookingId);
    expect(await confirm(bookingId)).toMatchObject({ status: 409, body: { error: "hold-cancelled" } });
    expect(await stored(bookingId)).toMatchObject({ booking: "Cancelled", code: null });
  });

  test("is a 409 when it is already paid for, naming the ticket it has, and charges nothing more", async () => {
    const bookingId = await hold();
    const paid = await confirmBooking(bookingId, PAYMENT);
    if (paid.state !== "confirmed") throw new Error(paid.state);
    const before = await everything();

    expect(await confirm(bookingId)).toMatchObject({ status: 409, body: { error: "already-confirmed", code: paid.code } });
    expect(await everything()).toBe(before);
  });

  test("takes POST only", async () => {
    const bookingId = await hold();
    const get = await send(loader, "GET", `/v1/bookings/${bookingId}/confirm`, { params: { id: bookingId } });
    expect(get).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
    expect(get.headers.get("Allow")).toBe("POST");
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, `/v1/bookings/${bookingId}/confirm`, { params: { id: bookingId }, body: PAYMENT });
      expect(reply).toMatchObject({ status: 405 });
      expect(reply.headers.get("Allow")).toBe("POST");
    }
    expect(await stored(bookingId)).toMatchObject({ booking: "Held" });
  });
});
