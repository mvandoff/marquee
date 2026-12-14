// GET /v1/bookings/:id, called the way the server calls it, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { cancelHold, confirmBooking, createHold } from "~/booking/checkout.server";
import { addShowtimes, endHoldIn, PAYMENT, runOut } from "~/booking/testing";
import { pool } from "../../../../db/pool";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./booking";

const MATINEE = "broad-street-1218-2-1345";
const NO_SUCH_BOOKING = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

async function hold(seats = ["F7", "F8"]) {
  const result = await createHold(MATINEE, seats);
  if (result.state !== "held") throw new Error(`Expected a hold on ${seats}, got ${result.state}.`);
  return result;
}

const get = (id: string) => send(loader, "GET", `/v1/bookings/${id}`, { params: { id } });

describe("GET /v1/bookings/:id", () => {
  test("is a hold that stands: its seats, total, end and the seconds left by the database's clock", async () => {
    const held = await hold();
    await endHoldIn(held.bookingId, 90);

    const { status, body } = await get(held.bookingId);

    expect(status).toBe(200);
    expect(body).toMatchObject({
      bookingId: held.bookingId,
      showtimeId: MATINEE,
      status: "Held",
      seats: ["F7", "F8"],
      totalCents: 2500,
      heldUntil: expect.any(String),
      code: null,
    });
    expect(body.secondsLeft).toBeGreaterThanOrEqual(89);
    expect(body.secondsLeft).toBeLessThanOrEqual(90);
  });

  test("is Expired once the hold has run out, before anything has marked it so", async () => {
    const held = await hold();
    await runOut(held.bookingId);
    expect((await get(held.bookingId)).body).toMatchObject({ status: "Expired", heldUntil: null, secondsLeft: null, code: null });
  });

  test("is Cancelled once the hold is given up", async () => {
    const held = await hold();
    await cancelHold(held.bookingId);
    expect((await get(held.bookingId)).body).toMatchObject({ status: "Cancelled", seats: ["F7", "F8"], heldUntil: null });
  });

  test("is Confirmed once paid for, with the ticket's code and what was paid, whatever a seat costs now", async () => {
    const held = await hold();
    const paid = await confirmBooking(held.bookingId, PAYMENT);
    if (paid.state !== "confirmed") throw new Error(paid.state);
    await pool.query("UPDATE showtimes SET price_cents = 2000 WHERE id = $1", [MATINEE]);

    expect((await get(held.bookingId)).body).toMatchObject({
      status: "Confirmed",
      code: paid.code,
      totalCents: 2500,
      heldUntil: null,
      secondsLeft: null,
    });
  });

  test("is a 404 for an id no booking has, and for anything that isn't an id", async () => {
    expect(await get(NO_SUCH_BOOKING)).toMatchObject({ status: 404, body: { error: "not-found" } });
    expect(await get("nope")).toMatchObject({ status: 404, body: { error: "not-found" } });
  });

  test("takes GET only: no PATCH, no DELETE", async () => {
    const held = await hold();
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, `/v1/bookings/${held.bookingId}`, { params: { id: held.bookingId } });
      expect(reply).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
      expect(reply.headers.get("Allow")).toBe("GET");
    }
    expect((await get(held.bookingId)).body).toMatchObject({ status: "Held" });
  });
});
