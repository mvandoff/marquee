// A ticket, read from the database by the code its booking was given.

import { beforeEach, describe, expect, test } from "bun:test";
import { bookings } from "~/data/bookings";
import { rooms } from "~/data/rooms";
import { pool } from "../../db/pool";
import { seed } from "../../db/seed";
import { emptyTestDatabase } from "../../db/testing";
import { confirmBooking, createHold } from "./checkout.server";
import { seatsIn } from "./seats";
import { addShowtimes, PAYMENT } from "./testing";
import { wayIn } from "./tickets";
import { getTicket } from "./tickets.server";

const MATINEE = "broad-street-1218-2-1345";

/** Holds seats and pays for them, and returns the booking's code. */
async function book(seats: string[]): Promise<string> {
  const held = await createHold(MATINEE, seats);
  if (held.state !== "held") throw new Error(held.state);
  const paid = await confirmBooking(held.bookingId, PAYMENT);
  if (paid.state !== "confirmed") throw new Error(paid.state);
  return paid.code;
}

describe("getTicket", () => {
  beforeEach(async () => {
    await emptyTestDatabase();
    await addShowtimes(MATINEE);
  });

  test("is the ticket of a booking just paid for: the showing, the seats, who booked and what they paid", async () => {
    const code = await book(["F8", "F7"]);

    const ticket = await getTicket(code);

    const seats = seatsIn(rooms.large, ["F7", "F8"]);
    expect(ticket).toMatchObject({
      code,
      showing: { id: MATINEE, film: { slug: "dune-part-three" }, cinema: { slug: "broad-street" } },
      seats,
      way: wayIn(rooms.large, seats),
      name: "Alex Morgan",
      email: "alex.morgan@example.com",
      paid: 2500,
      cardEnding: "4242",
    });
  });

  test("says when it was booked in the cinema's own time, whatever zone the database keeps", async () => {
    const code = await book(["F7"]);
    // A quarter to eleven in the morning in Richmond, said as the instant it is in UTC.
    await pool.query("UPDATE bookings SET booked_at = '2026-12-13T15:41:07Z' WHERE code = $1", [code]);
    expect((await getTicket(code))?.bookedAt).toBe("2026-12-13T10:41:07");

    // And in summer, when Richmond is four hours behind UTC rather than five.
    await pool.query("UPDATE bookings SET booked_at = '2026-07-04T00:05:00Z' WHERE code = $1", [code]);
    expect((await getTicket(code))?.bookedAt).toBe("2026-07-03T20:05:00");
  });

  test("finds the booking however its code was typed", async () => {
    const code = await book(["F7"]);
    expect((await getTicket(code.toLowerCase().replace("-", " ")))?.code).toBe(code);
    expect((await getTicket(` ${code.replace("-", "")} `))?.code).toBe(code);
  });

  test("shows its own seats as taken in the showing", async () => {
    const code = await book(["F7", "F8"]);
    expect((await getTicket(code))?.showing.taken).toEqual(["F7", "F8"]);
  });

  test("is null for a code no booking has", async () => {
    await book(["F7"]);
    expect(await getTicket("NOPE-0000")).toBeNull();
    expect(await getTicket("")).toBeNull();
  });

  test("is one booking's ticket and not another's", async () => {
    const [first, second] = [await book(["F7"]), await book(["F8", "F9"])];
    expect((await getTicket(first))?.seats.map((seat) => seat.id)).toEqual(["F7"]);
    expect((await getTicket(second))?.seats.map((seat) => seat.id)).toEqual(["F8", "F9"]);
  });

  test("is no ticket while the booking is only a hold", async () => {
    await createHold(MATINEE, ["F7"]);
    // A hold has no code yet: there is nothing for an address to name.
    expect((await pool.query("SELECT code FROM bookings")).rows).toEqual([{ code: null }]);
    expect(await getTicket("")).toBeNull();
  });
});

describe("getTicket, with the fixture seeded", () => {
  test("opens each of the fixture's example bookings as the fixture has it", async () => {
    await emptyTestDatabase();
    await seed();

    for (const booking of bookings) {
      const ticket = await getTicket(booking.code);
      expect(ticket).toMatchObject({
        code: booking.code,
        showing: { id: booking.showing },
        name: booking.name,
        email: booking.email,
        paid: booking.paid,
        cardEnding: booking.cardEnding,
        bookedAt: booking.bookedAt,
      });
      expect(ticket?.seats.map((seat) => seat.id)).toEqual(booking.seats);
    }
    expect((await getTicket("mq7f 3k92"))?.way.directions).toBe(
      "Take the left aisle to row F. F7 and F8 are the third and fourth seats in from the aisle.",
    );
  });
});
