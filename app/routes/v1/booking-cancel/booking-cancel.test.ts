// POST /v1/bookings/:id/cancel, called the way the server calls it, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { confirmBooking, createHold } from "~/booking/checkout.server";
import { activeSeats, addShowtimes, everything, PAYMENT, runOut, stored } from "~/booking/testing";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./booking-cancel";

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

const cancel = (id: string) => send(action, "POST", `/v1/bookings/${id}/cancel`, { params: { id } });

describe("POST /v1/bookings/:id/cancel", () => {
  test("gives up a hold that stands, and its seats are back on sale at once", async () => {
    const bookingId = await hold();

    const { status, body } = await cancel(bookingId);

    expect(status).toBe(200);
    expect(body).toEqual({ bookingId, showtimeId: MATINEE, status: "Cancelled", seats: ["F7", "F8"] });
    expect(await stored(bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" } });
    expect(await activeSeats(MATINEE)).toEqual({});
  });

  test("knows a booking by its id in capitals too, and answers with the id as the database has it", async () => {
    const bookingId = await hold();
    expect(await cancel(bookingId.toUpperCase())).toMatchObject({ status: 200, body: { bookingId, status: "Cancelled" } });
  });

  test("asked again, answers the same: it is cancelled", async () => {
    const bookingId = await hold();
    await cancel(bookingId);
    expect(await cancel(bookingId)).toMatchObject({ status: 200, body: { status: "Cancelled" } });
  });

  test("is a 409 for a booking that is paid for, which stays sold", async () => {
    const bookingId = await hold();
    await confirmBooking(bookingId, PAYMENT);
    const before = await everything();

    expect(await cancel(bookingId)).toMatchObject({ status: 409, body: { error: "already-confirmed" } });
    expect(await everything()).toBe(before);
  });

  test("is a 409 for a hold that has already run out", async () => {
    const bookingId = await hold();
    await runOut(bookingId);
    expect(await cancel(bookingId)).toMatchObject({ status: 409, body: { error: "hold-expired" } });
  });

  test("is a 404 for an id no booking has, and for anything that isn't an id", async () => {
    expect(await cancel(NO_SUCH_BOOKING)).toMatchObject({ status: 404, body: { error: "not-found" } });
    expect(await cancel("nope")).toMatchObject({ status: 404, body: { error: "not-found" } });
  });

  test("takes POST only", async () => {
    const bookingId = await hold();
    const get = await send(loader, "GET", `/v1/bookings/${bookingId}/cancel`, { params: { id: bookingId } });
    expect(get).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
    expect(get.headers.get("Allow")).toBe("POST");
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, `/v1/bookings/${bookingId}/cancel`, { params: { id: bookingId } });
      expect(reply).toMatchObject({ status: 405 });
      expect(reply.headers.get("Allow")).toBe("POST");
    }
    expect(await stored(bookingId)).toMatchObject({ booking: "Held" });
  });
});
