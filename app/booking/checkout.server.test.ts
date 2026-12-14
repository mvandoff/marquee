// The booking service against a real database: holding seats, paying for them, giving them up,
// and above all what happens when several customers want the same seat at once.

import { beforeEach, describe, expect, test } from "bun:test";
import { rooms } from "~/data/rooms";
import { pool } from "../../db/pool";
import { emptyTestDatabase } from "../../db/testing";
import { HOLD_SECONDS, type HoldResult } from "./checkout";
import { cancelHold, confirmBooking, createHold, getCheckout, holdAgain } from "./checkout.server";
import { MAX_SEATS } from "./seats";
import {
  activeSeats,
  addShowtimes,
  count,
  endHoldIn,
  everything,
  PAYMENT,
  runOut,
  sellAtBoxOffice,
  stored,
} from "./testing";

/** Dune: Part Three on opening day, in a large room: $12.50 a seat at the matinee, $16.50 in the evening. */
const MATINEE = "broad-street-1218-2-1345";
const EVENING = "broad-street-1218-2-2015";

const NO_SUCH_BOOKING = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE, EVENING);
});

type Held = Extract<HoldResult, { state: "held" }>;

/** A hold that must succeed. */
async function hold(seats: string[], showing = MATINEE): Promise<Held> {
  const result = await createHold(showing, seats);
  if (result.state !== "held") throw new Error(`Expected a hold on ${seats}, got ${result.state}.`);
  return result;
}

const ids = (held: Held) => held.order.seats.map((seat) => seat.id);

describe("createHold", () => {
  test("holds the seats for ten minutes, and says what was held and until when", async () => {
    const result = await hold(["F8", "F7"]);

    expect(result.bookingId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.order.showing.id).toBe(MATINEE);
    expect(ids(result)).toEqual(["F7", "F8"]);
    expect(result.order.total).toBe(2500);
    expect(result.secondsLeft).toBe(HOLD_SECONDS);

    // The end is the database's: ten minutes from its own now, the moment the booking was made.
    const { rows } = await pool.query<{ held_until: Date; length: number }>(
      "SELECT held_until, extract(epoch FROM held_until - created_at)::int AS length FROM bookings WHERE id = $1",
      [result.bookingId],
    );
    expect(rows[0].length).toBe(600);
    expect(result.heldUntil).toBe(rows[0].held_until.toISOString());
  });

  test("marks the booking and each of its seats held, with one end between them", async () => {
    const { bookingId } = await hold(["F7", "F8"]);
    expect(await stored(bookingId)).toEqual({
      booking: "Held",
      seats: { F7: "Held", F8: "Held" },
      code: null,
      oneEnd: true,
      live: true,
    });
  });

  test("answers with the showing as it now stands: the held seats are taken", async () => {
    await sellAtBoxOffice(MATINEE, ["A3"]);
    const { order } = await hold(["F7", "F8"]);
    expect(order.showing.taken).toEqual(["A3", "F7", "F8"]);
    expect(order.showing.seatsLeft).toBe(rooms.large.seats.length - 3);
  });

  test("reads seat ids as people write them", async () => {
    expect(ids(await hold([" f7", "F7", "f8 "]))).toEqual(["F7", "F8"]);
  });

  test("knows no showing by an id the database doesn't have", async () => {
    expect(await createHold("broad-street-1218-2-0300", ["F7"])).toEqual({ state: "not-found" });
    expect(await createHold("nope", ["F7"])).toEqual({ state: "not-found" });
    expect(await count("bookings")).toBe(0);
  });

  test("holds nothing for a choice of no seats", async () => {
    const result = await createHold(MATINEE, []);
    expect(result).toMatchObject({ state: "invalid", showing: { id: MATINEE }, unknown: [] });
    expect(await count("bookings")).toBe(0);
  });

  test("holds nothing when any of the choice is not a seat of the room, and names what isn't", async () => {
    const result = await createHold(MATINEE, ["F7", "Z9", "A1"]);
    expect(result).toMatchObject({ state: "invalid", showing: { id: MATINEE }, unknown: ["Z9", "A1"] });
    expect(await count("bookings")).toBe(0);
    expect(await count("showtime_seats")).toBe(0);
  });

  test(`holds ${MAX_SEATS} seats in one booking, and refuses ${MAX_SEATS + 1}`, async () => {
    const row = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13"];
    expect(await createHold(MATINEE, row)).toMatchObject({ state: "too-many", showing: { id: MATINEE }, most: MAX_SEATS });
    expect(await count("bookings")).toBe(0);

    expect(ids(await hold(row.slice(0, MAX_SEATS)))).toEqual(row.slice(0, MAX_SEATS));
  });

  describe("when someone else has a seat", () => {
    test("refuses a seat sold at the box office", async () => {
      await sellAtBoxOffice(MATINEE, ["F7"]);
      const result = await createHold(MATINEE, ["F7"]);
      expect(result).toMatchObject({ state: "refused", showing: { id: MATINEE }, kept: [], taken: ["F7"] });
    });

    test("refuses a seat another customer holds", async () => {
      await hold(["F7"]);
      expect(await createHold(MATINEE, ["F7"])).toMatchObject({ state: "refused", kept: [], taken: ["F7"] });
    });

    test("refuses a seat another customer has paid for", async () => {
      const first = await hold(["F7"]);
      await confirmBooking(first.bookingId, PAYMENT);
      expect(await createHold(MATINEE, ["F7"])).toMatchObject({ state: "refused", kept: [], taken: ["F7"] });
      expect(await stored(first.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed" } });
    });

    test("names exactly which of the seats were taken and which were not", async () => {
      await hold(["F8"]);
      await sellAtBoxOffice(MATINEE, ["F10"]);
      const result = await createHold(MATINEE, ["F7", "F8", "F9", "F10", "F11"]);
      expect(result).toMatchObject({ state: "refused", kept: ["F7", "F9", "F11"], taken: ["F8", "F10"] });
    });

    test("holds none of the seats, not even the free ones, and leaves no booking behind", async () => {
      const first = await hold(["F8"]);
      const before = await everything();

      await createHold(MATINEE, ["F7", "F8", "F9"]);

      expect(await everything()).toBe(before);
      expect(await activeSeats(MATINEE)).toEqual({ F8: first.bookingId });
    });

    test("answers with the showing as it stands, for the seat picker to open on", async () => {
      await hold(["F8"]);
      const result = await createHold(MATINEE, ["F7", "F8"]);
      if (result.state !== "refused") throw new Error(result.state);
      expect(result.showing.taken).toEqual(["F8"]);
      expect(result.showing.seatsLeft).toBe(rooms.large.seats.length - 1);
    });

    test("is no obstacle to the same seat at another showing", async () => {
      await hold(["F7"], MATINEE);
      const evening = await hold(["F7"], EVENING);
      expect(evening.order.total).toBe(1650);
      expect(Object.keys(await activeSeats(EVENING))).toEqual(["F7"]);
    });
  });

  describe("when a hold has run out", () => {
    test("the seats can be held again, by the next customer to ask", async () => {
      const first = await hold(["F7", "F8"]);
      await runOut(first.bookingId);

      const second = await hold(["F8", "F9"]);

      expect(await activeSeats(MATINEE)).toEqual({ F8: second.bookingId, F9: second.bookingId });
    });

    test("the next hold at the showing marks it expired, booking and seats together", async () => {
      const first = await hold(["F7", "F8"]);
      await runOut(first.bookingId);
      expect(await stored(first.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, live: false });

      // Seats the first hold never had: every hold that has run out at the showing is marked.
      await hold(["A3"]);

      expect(await stored(first.bookingId)).toEqual({
        booking: "Expired",
        seats: { F7: "Expired", F8: "Expired" },
        code: null,
        oneEnd: true,
        live: false,
      });
    });

    test("a refused hold marks it expired all the same", async () => {
      const stale = await hold(["F7"]);
      await runOut(stale.bookingId);
      await sellAtBoxOffice(MATINEE, ["A3"]);

      expect(await createHold(MATINEE, ["A3"])).toMatchObject({ state: "refused" });

      expect(await stored(stale.bookingId)).toMatchObject({ booking: "Expired", seats: { F7: "Expired" } });
    });

    test("holds with time left are left alone, and so are another showing's", async () => {
      const live = await hold(["F7"]);
      const elsewhere = await hold(["F7"], EVENING);
      await runOut(elsewhere.bookingId);

      await hold(["F8"]);

      expect(await stored(live.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held" }, live: true });
      expect(await stored(elsewhere.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held" }, live: false });
    });

    test("a hold with a second still to go is still a hold", async () => {
      const first = await hold(["F7"]);
      await endHoldIn(first.bookingId, 1);
      expect(await createHold(MATINEE, ["F7"])).toMatchObject({ state: "refused", taken: ["F7"] });
      expect(await stored(first.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held" } });
    });
  });
});

describe("createHold, given the hold the customer already has", () => {
  test("gives the old hold up and holds the new seats, the ones the two share included", async () => {
    const old = await hold(["F7", "F8"]);

    const result = await createHold(MATINEE, ["F8", "F9"], old.bookingId);

    if (result.state !== "held") throw new Error(result.state);
    expect(result.bookingId).not.toBe(old.bookingId);
    expect(ids(result)).toEqual(["F8", "F9"]);
    expect(result.secondsLeft).toBe(HOLD_SECONDS);
    expect(await stored(old.bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" } });
    expect(await stored(result.bookingId)).toMatchObject({ booking: "Held", seats: { F8: "Held", F9: "Held" }, live: true });
    expect(await activeSeats(MATINEE)).toEqual({ F8: result.bookingId, F9: result.bookingId });
  });

  test("holds the same seats afresh when they are asked for again", async () => {
    const old = await hold(["F7", "F8"]);
    await endHoldIn(old.bookingId, 30);

    const result = await createHold(MATINEE, ["F7", "F8"], old.bookingId);

    expect(result).toMatchObject({ state: "held", secondsLeft: HOLD_SECONDS });
    if (result.state !== "held") throw new Error(result.state);
    expect(await stored(old.bookingId)).toMatchObject({ booking: "Cancelled" });
    expect(await activeSeats(MATINEE)).toEqual({ F7: result.bookingId, F8: result.bookingId });
  });

  test("answers with the showing as it now stands: the seats given up are free", async () => {
    await sellAtBoxOffice(MATINEE, ["A3"]);
    const old = await hold(["F7", "F8"]);
    const result = await createHold(MATINEE, ["G1"], old.bookingId);
    if (result.state !== "held") throw new Error(result.state);
    expect(result.order.showing.taken).toEqual(["A3", "G1"]);
    expect(result.order.showing.seatsLeft).toBe(rooms.large.seats.length - 2);
  });

  test("refused a seat someone else has, keeps the old hold exactly as it was", async () => {
    const old = await hold(["F7", "F8"]);
    await hold(["F9"]);
    const before = await everything();

    const result = await createHold(MATINEE, ["F7", "F8", "F9", "F10"], old.bookingId);

    // The customer's own seats are not among the ones that went.
    expect(result).toMatchObject({ state: "refused", kept: ["F7", "F8", "F10"], taken: ["F9"] });
    expect(await everything()).toBe(before);
    expect(await stored(old.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, live: true });
  });

  test("asked for seats that are no seats, or too many, keeps the old hold too", async () => {
    const old = await hold(["F7"]);
    const before = await everything();
    expect(await createHold(MATINEE, ["Z9"], old.bookingId)).toMatchObject({ state: "invalid" });
    expect(await createHold(MATINEE, [], old.bookingId)).toMatchObject({ state: "invalid" });
    const row = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13"];
    expect(await createHold(MATINEE, row, old.bookingId)).toMatchObject({ state: "too-many" });
    expect(await everything()).toBe(before);
  });

  test("leaves a hold at another showing alone", async () => {
    const elsewhere = await hold(["F7"], EVENING);
    const result = await createHold(MATINEE, ["F7"], elsewhere.bookingId);
    expect(result).toMatchObject({ state: "held" });
    expect(await stored(elsewhere.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held" }, live: true });
  });

  test("takes no lock on a hold at another showing, so it never waits on one", async () => {
    const elsewhere = await hold(["F7"], EVENING);
    // Another transaction has that booking locked, as paying for it would.
    const other = await pool.connect();
    await other.query("BEGIN");
    await other.query("SELECT id FROM bookings WHERE id = $1 FOR UPDATE", [elsewhere.bookingId]);

    const asked = createHold(MATINEE, ["F8"], elsewhere.bookingId);
    const first = await Promise.race([asked.then((result) => result.state), Bun.sleep(1000).then(() => "kept waiting")]);
    await other.query("ROLLBACK");
    other.release();
    await asked;

    expect(first).toBe("held");
    expect(await stored(elsewhere.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held" }, live: true });
  });

  test("gives up nothing for a hold that has run out: its seats are anyone's", async () => {
    const old = await hold(["F7", "F8"]);
    await runOut(old.bookingId);
    const other = await hold(["F8"]);

    expect(await createHold(MATINEE, ["F7", "F8"], old.bookingId)).toMatchObject({ state: "refused", kept: ["F7"], taken: ["F8"] });

    expect(await stored(old.bookingId)).toMatchObject({ booking: "Expired" });
    expect(await activeSeats(MATINEE)).toEqual({ F8: other.bookingId });
  });

  test("never gives up a booking that is paid for", async () => {
    const paid = await hold(["F7", "F8"]);
    await confirmBooking(paid.bookingId, PAYMENT);

    expect(await createHold(MATINEE, ["F8", "F9"], paid.bookingId)).toMatchObject({ state: "refused", kept: ["F9"], taken: ["F8"] });

    expect(await stored(paid.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" } });
  });

  test("holds as if nothing were given for an id no booking has, or anything that isn't an id", async () => {
    await hold(["F7"]);
    expect(await createHold(MATINEE, ["F8"], NO_SUCH_BOOKING)).toMatchObject({ state: "held" });
    expect(await createHold(MATINEE, ["F9"], "nope")).toMatchObject({ state: "held" });
    expect(await createHold(MATINEE, ["F7"], "nope")).toMatchObject({ state: "refused", taken: ["F7"] });
    expect(await createHold(MATINEE, ["F10"], null)).toMatchObject({ state: "held" });
  });

  test("asked twice at the same moment, gives the old hold up once and holds the seats once", async () => {
    for (let round = 0; round < 10; round++) {
      await emptyShowing();
      const old = await hold(["F7", "F8"]);

      const results = await Promise.all([
        createHold(MATINEE, ["F8", "F9"], old.bookingId),
        createHold(MATINEE, ["F8", "F9"], old.bookingId),
      ]);

      const held = results.filter((result) => result.state === "held");
      expect(held).toHaveLength(1);
      expect(results.filter((result) => result.state === "refused")).toHaveLength(1);
      if (held[0].state !== "held") throw new Error(held[0].state);
      expect(await stored(old.bookingId)).toMatchObject({ booking: "Cancelled" });
      expect(await activeSeats(MATINEE)).toEqual({ F8: held[0].bookingId, F9: held[0].bookingId });
    }
  });

  test("given up for new seats while it is being paid for, it ends one way or the other, never between", async () => {
    for (let round = 0; round < 10; round++) {
      await emptyShowing();
      const old = await hold(["F7", "F8"]);

      const [paid, moved] = await Promise.all([
        confirmBooking(old.bookingId, PAYMENT),
        createHold(MATINEE, ["F8", "F9"], old.bookingId),
      ]);

      if (paid.state === "confirmed") {
        // Paid first: the booking is sold as it was, and F8 is refused to the move.
        expect(moved).toMatchObject({ state: "refused", kept: ["F9"], taken: ["F8"] });
        expect(await activeSeats(MATINEE)).toEqual({ F7: old.bookingId, F8: old.bookingId });
      } else {
        // Moved first: there was no hold left to pay for.
        expect(paid).toMatchObject({ state: "cancelled" });
        if (moved.state !== "held") throw new Error(moved.state);
        expect(await activeSeats(MATINEE)).toEqual({ F8: moved.bookingId, F9: moved.bookingId });
      }
    }
  });
});

describe("holdAgain", () => {
  test("holds a run-out booking's seats afresh, as a booking of its own", async () => {
    const old = await hold(["F7", "F8"]);
    await runOut(old.bookingId);

    const result = await holdAgain(old.bookingId);

    if (result.state !== "held") throw new Error(result.state);
    expect(result.bookingId).not.toBe(old.bookingId);
    expect(result.order.showing.id).toBe(MATINEE);
    expect(ids(result)).toEqual(["F7", "F8"]);
    expect(result.secondsLeft).toBe(HOLD_SECONDS);
    expect(await stored(old.bookingId)).toMatchObject({ booking: "Expired" });
    expect(await activeSeats(MATINEE)).toEqual({ F7: result.bookingId, F8: result.bookingId });
  });

  test("is refused the seats someone else took in the meantime, and says which", async () => {
    const old = await hold(["F7", "F8"]);
    await runOut(old.bookingId);
    await hold(["F8"]);

    expect(await holdAgain(old.bookingId)).toMatchObject({
      state: "refused",
      showing: { id: MATINEE },
      kept: ["F7"],
      taken: ["F8"],
    });
  });

  test("takes the place of a hold that still has time left, rather than being refused its own seats", async () => {
    const old = await hold(["F7", "F8"]);
    await endHoldIn(old.bookingId, 1);

    const result = await holdAgain(old.bookingId);

    if (result.state !== "held") throw new Error(result.state);
    expect(await stored(old.bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" } });
    expect(await activeSeats(MATINEE)).toEqual({ F7: result.bookingId, F8: result.bookingId });
  });

  test("holds the seats of a booking the customer gave up", async () => {
    const old = await hold(["F7"]);
    await cancelHold(old.bookingId);
    expect(await holdAgain(old.bookingId)).toMatchObject({ state: "held" });
  });

  test("holds nothing for a booking that is paid for, and answers with its ticket's code", async () => {
    const old = await hold(["F7"]);
    const paid = await confirmBooking(old.bookingId, PAYMENT);
    if (paid.state !== "confirmed") throw new Error(paid.state);
    const before = await everything();

    expect(await holdAgain(old.bookingId)).toEqual({ state: "already-confirmed", code: paid.code });

    expect(await everything()).toBe(before);
  });

  test("knows no booking by an id none has, or by anything that isn't an id", async () => {
    expect(await holdAgain(NO_SUCH_BOOKING)).toEqual({ state: "not-found" });
    expect(await holdAgain("nope")).toEqual({ state: "not-found" });
    expect(await count("bookings")).toBe(0);
  });
});

/** What a round of holds asked for at the same moment left behind, checked from every side. */
async function expectNoSeatTwice(parties: string[][], results: HoldResult[]) {
  const winners = results.flatMap((result, index) => (result.state === "held" ? [{ result, seats: parties[index] }] : []));
  const held = new Map(winners.flatMap(({ result, seats }) => seats.map((seat) => [seat, result.bookingId] as const)));

  // No seat went to two of them.
  expect(held.size).toBe(winners.reduce((sum, winner) => sum + winner.seats.length, 0));

  // The database has exactly the winners' seats, each with its winner, and exactly their bookings.
  expect(await activeSeats(MATINEE)).toEqual(Object.fromEntries([...held].sort(([a], [b]) => (a < b ? -1 : 1))));
  expect(await count("showtime_seats")).toBe(held.size);
  expect(await count("bookings")).toBe(winners.length);
  for (const { result, seats } of winners) {
    expect(await stored(result.bookingId)).toMatchObject({
      booking: "Held",
      seats: Object.fromEntries(seats.map((seat) => [seat, "Held"])),
      oneEnd: true,
    });
  }

  // Everyone else was refused, and told exactly which of their seats had gone when they asked:
  // what the winners before them had, taking the winners in the order they got their seats.
  const { rows: inOrder } = await pool.query<{ seats: string[] }>(
    "SELECT array_agg(seat_id) AS seats FROM showtime_seats GROUP BY booking_id ORDER BY min(id)",
  );
  results.forEach((result, index) => {
    if (result.state === "held") return;
    if (result.state !== "refused") throw new Error(`Party ${index} got ${result.state}.`);
    const wanted = [...parties[index]].sort();
    const taken = [...result.taken].sort();

    expect(taken.length).toBeGreaterThan(0);
    expect([...result.kept, ...result.taken].sort()).toEqual(wanted);
    const gone = new Set<string>();
    const goneAtSomeMoment = inOrder.map(({ seats }) => {
      for (const seat of seats) gone.add(seat);
      return wanted.filter((seat) => gone.has(seat));
    });
    expect(goneAtSomeMoment).toContainEqual(taken);
  });
}

async function emptyShowing() {
  await pool.query("TRUNCATE showtime_seats, bookings");
}

describe("customers asking for the same seats at the same moment", () => {
  test("one seat goes to exactly one of twelve, and the rest are told it was taken", async () => {
    for (let round = 0; round < 25; round++) {
      await emptyShowing();
      const parties = Array.from({ length: 12 }, () => ["F7"]);
      const results = await Promise.all(parties.map((seats) => createHold(MATINEE, seats)));

      expect(results.filter((result) => result.state === "held")).toHaveLength(1);
      for (const result of results) {
        if (result.state !== "held") expect(result).toMatchObject({ state: "refused", kept: [], taken: ["F7"] });
      }
      await expectNoSeatTwice(parties, results);
    }
  }, 60_000);

  test("of two parties that overlap by a seat, one gets all of its seats and the other none", async () => {
    for (let round = 0; round < 100; round++) {
      await emptyShowing();
      const parties = [
        ["F7", "F8"],
        ["F8", "F9"],
      ];
      const results = await Promise.all(parties.map((seats) => createHold(MATINEE, seats)));

      expect(results.map((result) => result.state).sort()).toEqual(["held", "refused"]);
      const loser = results.find((result) => result.state === "refused");
      expect(loser).toMatchObject({ taken: ["F8"] });
      await expectNoSeatTwice(parties, results);
    }
  }, 60_000);

  test("three parties, each overlapping the next in a ring, never deadlock: one wins and two are refused", async () => {
    for (let round = 0; round < 100; round++) {
      await emptyShowing();
      const parties = [
        ["F7", "F8"],
        ["F8", "F9"],
        ["F9", "F7"],
      ];
      const results = await Promise.all(parties.map((seats) => createHold(MATINEE, seats)));

      expect(results.map((result) => result.state).sort()).toEqual(["held", "refused", "refused"]);
      await expectNoSeatTwice(parties, results);
    }
  }, 60_000);

  test("a crowd after one row, in parties of every size, ends with no seat held twice and no party split", async () => {
    const row = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13", "F14"];
    for (let round = 0; round < 30; round++) {
      await emptyShowing();
      // Twenty parties, each a run of one to four seats starting anywhere in the row, asked for in any order.
      const parties = Array.from({ length: 20 }, (_, index) => {
        const start = (index * 7 + round * 3) % row.length;
        const run = row.slice(start, start + 1 + ((index + round) % 4));
        return index % 2 === 0 ? run : [...run].reverse();
      });
      const results = await Promise.all(parties.map((seats) => createHold(MATINEE, seats)));

      expect(results.some((result) => result.state === "held")).toBe(true);
      await expectNoSeatTwice(parties, results);
    }
  }, 60_000);

  test("holds that have run out are taken over in the same rush, once each", async () => {
    for (let round = 0; round < 25; round++) {
      await emptyShowing();
      const stale = await hold(["F7", "F8", "F9"]);
      await runOut(stale.bookingId);

      const parties = [["F7", "F8"], ["F8", "F9"], ["F9", "F7"], ["F7"], ["F9"]];
      const results = await Promise.all(parties.map((seats) => createHold(MATINEE, seats)));

      expect(await stored(stale.bookingId)).toMatchObject({
        booking: "Expired",
        seats: { F7: "Expired", F8: "Expired", F9: "Expired" },
      });
      // The stale hold's rows are still there, as the record of a hold that ended.
      await pool.query("DELETE FROM showtime_seats WHERE booking_id = $1", [stale.bookingId]);
      await pool.query("DELETE FROM bookings WHERE id = $1", [stale.bookingId]);
      expect(results.some((result) => result.state === "held")).toBe(true);
      await expectNoSeatTwice(parties, results);
    }
  }, 60_000);

  test("the same seats at two showings go to one party at each", async () => {
    const results = await Promise.all([
      createHold(MATINEE, ["F7", "F8"]),
      createHold(EVENING, ["F7", "F8"]),
      createHold(MATINEE, ["F8", "F9"]),
      createHold(EVENING, ["F8", "F9"]),
    ]);
    expect(results.filter((result) => result.state === "held")).toHaveLength(2);
    expect(Object.keys(await activeSeats(MATINEE))).toHaveLength(2);
    expect(Object.keys(await activeSeats(EVENING))).toHaveLength(2);
  });
});

describe("getCheckout", () => {
  test("is the hold while it stands: the order, and the time left by the database's clock", async () => {
    const held = await hold(["F7", "F8"]);
    await endHoldIn(held.bookingId, 90);

    const checkout = await getCheckout(held.bookingId);

    if (checkout?.state !== "held") throw new Error(checkout?.state);
    expect(checkout.bookingId).toBe(held.bookingId);
    expect(checkout.order.showing.id).toBe(MATINEE);
    expect(checkout.order.seats.map((seat) => seat.id)).toEqual(["F7", "F8"]);
    expect(checkout.order.total).toBe(2500);
    expect(checkout.secondsLeft).toBeGreaterThanOrEqual(89);
    expect(checkout.secondsLeft).toBeLessThanOrEqual(90);
    const { rows } = await pool.query<{ held_until: Date }>("SELECT held_until FROM bookings WHERE id = $1", [held.bookingId]);
    expect(checkout.heldUntil).toBe(rows[0].held_until.toISOString());
  });

  test("counts a hold just made as the whole ten minutes", async () => {
    const held = await hold(["F7"]);
    const checkout = await getCheckout(held.bookingId);
    if (checkout?.state !== "held") throw new Error(checkout?.state);
    expect(checkout.secondsLeft).toBeGreaterThanOrEqual(HOLD_SECONDS - 1);
    expect(checkout.secondsLeft).toBeLessThanOrEqual(HOLD_SECONDS);
    expect(checkout.heldUntil).toBe(held.heldUntil);
  });

  test("still has a second left on a hold in its last second", async () => {
    const held = await hold(["F7"]);
    await endHoldIn(held.bookingId, 0.4);
    expect(await getCheckout(held.bookingId)).toMatchObject({ state: "held", secondsLeft: 1 });
  });

  test("shows the showing with the held seats taken while the hold stands, and free once it has run out", async () => {
    const held = await hold(["F7", "F8"]);
    expect((await getCheckout(held.bookingId))?.order.showing.taken).toEqual(["F7", "F8"]);
    await runOut(held.bookingId);
    expect((await getCheckout(held.bookingId))?.order.showing.taken).toEqual([]);
  });

  test("is expired once the hold has run out, before anything has marked it so", async () => {
    const held = await hold(["F7", "F8"]);
    await runOut(held.bookingId);

    const checkout = await getCheckout(held.bookingId);

    expect(checkout).toMatchObject({ state: "expired", bookingId: held.bookingId, order: { total: 2500 } });
    // Nobody has them yet: all of them could be held again.
    expect(checkout).toMatchObject({ kept: ["F7", "F8"], taken: [] });
    expect(checkout?.order.seats.map((seat) => seat.id)).toEqual(["F7", "F8"]);
    expect(await stored(held.bookingId)).toMatchObject({ booking: "Held" });
  });

  test("is expired once the hold is marked so, even with its seats held again by someone else", async () => {
    const first = await hold(["F7", "F8"]);
    await runOut(first.bookingId);
    await hold(["F7"]);

    const checkout = await getCheckout(first.bookingId);

    expect(checkout).toMatchObject({ state: "expired" });
    expect(checkout?.order.seats.map((seat) => seat.id)).toEqual(["F7", "F8"]);
    expect(checkout?.order.showing.taken).toEqual(["F7"]);
    // Which of its seats could still be held again, and which someone else now has.
    expect(checkout).toMatchObject({ kept: ["F8"], taken: ["F7"] });
  });

  test("is cancelled once the customer has given the seats up", async () => {
    const held = await hold(["F7"]);
    await cancelHold(held.bookingId);
    expect(await getCheckout(held.bookingId)).toMatchObject({ state: "cancelled", bookingId: held.bookingId });
  });

  test("is confirmed, with the ticket's code, once it is paid for", async () => {
    const held = await hold(["F7", "F8"]);
    const paid = await confirmBooking(held.bookingId, PAYMENT);
    if (paid.state !== "confirmed") throw new Error(paid.state);

    const checkout = await getCheckout(held.bookingId);

    expect(checkout).toMatchObject({ state: "confirmed", code: paid.code, order: { total: 2500 } });
    expect(checkout?.order.seats.map((seat) => seat.id)).toEqual(["F7", "F8"]);
  });

  test("once paid for, totals what was paid, whatever a seat costs now", async () => {
    const held = await hold(["F7", "F8"]);
    await confirmBooking(held.bookingId, PAYMENT);
    await pool.query("UPDATE showtimes SET price_cents = 2000 WHERE id = $1", [MATINEE]);

    expect(await getCheckout(held.bookingId)).toMatchObject({ state: "confirmed", order: { total: 2500 } });
  });

  test("is null for an id no booking has, and for anything that isn't an id", async () => {
    expect(await getCheckout(NO_SUCH_BOOKING)).toBeNull();
    expect(await getCheckout("nope")).toBeNull();
    expect(await getCheckout("")).toBeNull();
  });
});

describe("confirmBooking", () => {
  test("confirms a hold that stands, and says what was sold: the code, the seats, what was paid and when", async () => {
    const held = await hold(["F8", "F7"]);

    const result = await confirmBooking(held.bookingId, PAYMENT);

    if (result.state !== "confirmed") throw new Error(result.state);
    expect(result.bookingId).toBe(held.bookingId);
    expect(result.code).toMatch(/^MQ[2-9A-HJ-NP-Z]{2}-[2-9A-HJ-NP-Z]{4}$/);
    expect(result.showingId).toBe(MATINEE);
    expect(result.seats).toEqual(["F7", "F8"]);
    expect(result.paid).toBe(2500);
    const { rows } = await pool.query<{ booked_at: Date }>("SELECT booked_at FROM bookings WHERE id = $1", [held.bookingId]);
    expect(result.bookedAt).toBe(rows[0].booked_at.toISOString());
  });

  test("marks the booking and each of its seats confirmed, with no end left on either", async () => {
    const held = await hold(["F7", "F8"]);
    const result = await confirmBooking(held.bookingId, PAYMENT);
    if (result.state !== "confirmed") throw new Error(result.state);

    expect(await stored(held.bookingId)).toEqual({
      booking: "Confirmed",
      seats: { F7: "Confirmed", F8: "Confirmed" },
      code: result.code,
      oneEnd: true,
      live: null,
    });
  });

  test("keeps who booked, what they paid and the card's last four digits, and nothing else of the card", async () => {
    const held = await hold(["F7", "F8"]);
    await confirmBooking(held.bookingId, {
      name: "  Priya Raman ",
      email: " priya.raman@example.com ",
      card: "4000-0000-0000-0005",
      expiry: "8/28",
      securityCode: "1234",
    });

    const { rows } = await pool.query(
      `SELECT name, email, paid_cents, card_ending, booked_at BETWEEN created_at AND now() AS booked_just_now
         FROM bookings WHERE id = $1`,
      [held.bookingId],
    );
    expect(rows).toEqual([
      {
        name: "Priya Raman",
        email: "priya.raman@example.com",
        paid_cents: 2500,
        card_ending: "0005",
        booked_just_now: true,
      },
    ]);
    expect(await everything()).not.toContain("4000");
  });

  test("charges the showing's own price", async () => {
    const held = await hold(["F7", "F8", "F9"], EVENING);
    expect(await confirmBooking(held.bookingId, PAYMENT)).toMatchObject({ state: "confirmed", paid: 3 * 1650 });
  });

  test("sends back the form's mistakes, and leaves the hold exactly as it was", async () => {
    const held = await hold(["F7", "F8"]);
    const before = await everything();

    const result = await confirmBooking(held.bookingId, { ...PAYMENT, email: "alex.morgan@example", securityCode: "" });

    expect(result).toEqual({
      state: "invalid",
      errors: {
        email: "The part after the @ needs a dot, like example.com.",
        securityCode: "Enter the security code: 3 digits on the back, or 4 on the front.",
      },
    });
    expect(await everything()).toBe(before);
    expect(await stored(held.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, live: true });
  });

  test("never confirms a hold that has run out, marked expired or not", async () => {
    const held = await hold(["F7", "F8"]);
    await runOut(held.bookingId);
    const before = await everything();

    // It says which showing and seats the hold was for, so the customer can be shown the way back to them.
    expect(await confirmBooking(held.bookingId, PAYMENT)).toEqual({ state: "expired", showingId: MATINEE, seats: ["F7", "F8"] });

    expect(await everything()).toBe(before);
    expect(await stored(held.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, code: null, live: false });
  });

  test("never confirms a hold whose seats have gone to someone else since it ran out", async () => {
    const first = await hold(["F7", "F8"]);
    await runOut(first.bookingId);
    const second = await hold(["F8", "F9"]);

    expect(await confirmBooking(first.bookingId, PAYMENT)).toMatchObject({ state: "expired" });

    expect(await stored(first.bookingId)).toMatchObject({ booking: "Expired", seats: { F7: "Expired", F8: "Expired" }, code: null });
    expect(await activeSeats(MATINEE)).toEqual({ F8: second.bookingId, F9: second.bookingId });
    expect(await confirmBooking(second.bookingId, PAYMENT)).toMatchObject({ state: "confirmed", seats: ["F8", "F9"] });
  });

  test("never confirms a hold the customer gave up", async () => {
    const held = await hold(["F7"]);
    await cancelHold(held.bookingId);
    expect(await confirmBooking(held.bookingId, PAYMENT)).toEqual({ state: "cancelled", showingId: MATINEE, seats: ["F7"] });
    expect(await stored(held.bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled" }, code: null });
  });

  test("knows no booking by an id none has, or by anything that isn't an id", async () => {
    expect(await confirmBooking(NO_SUCH_BOOKING, PAYMENT)).toEqual({ state: "not-found" });
    expect(await confirmBooking("nope", PAYMENT)).toEqual({ state: "not-found" });
  });

  test("paid for a second time, answers with the ticket it already has and charges nothing more", async () => {
    const held = await hold(["F7"]);
    const first = await confirmBooking(held.bookingId, PAYMENT);
    if (first.state !== "confirmed") throw new Error(first.state);
    const before = await everything();

    expect(await confirmBooking(held.bookingId, { ...PAYMENT, name: "Someone Else" })).toEqual({
      state: "already-confirmed",
      code: first.code,
    });
    expect(await everything()).toBe(before);
  });

  test("pressed many times at once, sells the seats once, under one code", async () => {
    for (let round = 0; round < 10; round++) {
      await emptyShowing();
      const held = await hold(["F7", "F8"]);

      const results = await Promise.all(Array.from({ length: 8 }, () => confirmBooking(held.bookingId, PAYMENT)));

      const confirmed = results.filter((result) => result.state === "confirmed");
      expect(confirmed).toHaveLength(1);
      const code = confirmed[0].state === "confirmed" ? confirmed[0].code : "";
      for (const result of results) {
        if (result.state !== "confirmed") expect(result).toEqual({ state: "already-confirmed", code });
      }
      expect(await stored(held.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" }, code });
    }
  }, 60_000);

  test("paid for while another customer asks for the same seats, the seats are sold once", async () => {
    for (let round = 0; round < 25; round++) {
      await emptyShowing();
      const held = await hold(["F7", "F8"]);

      const [paid, other] = await Promise.all([confirmBooking(held.bookingId, PAYMENT), createHold(MATINEE, ["F8", "F9"])]);

      expect(paid).toMatchObject({ state: "confirmed" });
      expect(other).toMatchObject({ state: "refused", kept: ["F9"], taken: ["F8"] });
      expect(await activeSeats(MATINEE)).toEqual({ F7: held.bookingId, F8: held.bookingId });
      expect(await stored(held.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" } });
    }
  }, 60_000);

  describe("when the code it draws is already another booking's", () => {
    /** Draws the given codes in turn, and counts the draws. */
    function draws(...codes: string[]) {
      const drawn: string[] = [];
      const draw = () => {
        const code = codes[Math.min(drawn.length, codes.length - 1)];
        drawn.push(code);
        return code;
      };
      return { draw, drawn };
    }

    async function confirmedAs(code: string, seat: string) {
      const held = await hold([seat]);
      expect(await confirmBooking(held.bookingId, PAYMENT, draws(code).draw)).toMatchObject({ state: "confirmed", code });
      return held;
    }

    test("draws again, and the confirmation goes through whole", async () => {
      await confirmedAs("MQ7F-3K92", "A3");
      const held = await hold(["F7", "F8"]);
      const { draw, drawn } = draws("MQ7F-3K92", "MQ7F-3K92", "MQ2W-8C42");

      const result = await confirmBooking(held.bookingId, PAYMENT, draw);

      expect(result).toMatchObject({ state: "confirmed", code: "MQ2W-8C42", seats: ["F7", "F8"], paid: 2500 });
      expect(drawn).toEqual(["MQ7F-3K92", "MQ7F-3K92", "MQ2W-8C42"]);
      expect(await stored(held.bookingId)).toEqual({
        booking: "Confirmed",
        seats: { F7: "Confirmed", F8: "Confirmed" },
        code: "MQ2W-8C42",
        oneEnd: true,
        live: null,
      });
    });

    test("gives up after a few draws rather than drawing for ever, and leaves the hold as it was", async () => {
      await confirmedAs("MQ7F-3K92", "A3");
      const held = await hold(["F7", "F8"]);
      const before = await everything();
      const { draw, drawn } = draws("MQ7F-3K92");

      await expect(confirmBooking(held.bookingId, PAYMENT, draw)).rejects.toThrow(/code/);

      expect(drawn.length).toBeGreaterThan(1);
      expect(drawn.length).toBeLessThan(20);
      expect(await everything()).toBe(before);
      expect(await stored(held.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, code: null });
      // The connection it failed on is none the worse: the same hold confirms with a free code.
      expect(await confirmBooking(held.bookingId, PAYMENT)).toMatchObject({ state: "confirmed" });
    });

    test("two bookings that draw the same code at the same moment both go through, under different codes", async () => {
      for (let round = 0; round < 10; round++) {
        await emptyShowing();
        const [a, b] = [await hold(["F7"]), await hold(["F8"])];

        const results = await Promise.all([
          confirmBooking(a.bookingId, PAYMENT, draws("MQAA-AAAA", "MQBB-BBBB").draw),
          confirmBooking(b.bookingId, PAYMENT, draws("MQAA-AAAA", "MQCC-CCCC").draw),
        ]);

        expect(results.map((result) => result.state)).toEqual(["confirmed", "confirmed"]);
        const codes = results.map((result) => (result.state === "confirmed" ? result.code : ""));
        expect(new Set(codes).size).toBe(2);
        expect(codes).toContain("MQAA-AAAA");
        expect(await stored(a.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed" }, code: codes[0] });
        expect(await stored(b.bookingId)).toMatchObject({ booking: "Confirmed", seats: { F8: "Confirmed" }, code: codes[1] });
      }
    }, 60_000);
  });
});

describe("cancelHold", () => {
  test("gives up a hold that stands, and says which showing and seats it was for", async () => {
    const held = await hold(["F8", "F7"]);
    expect(await cancelHold(held.bookingId)).toEqual({
      state: "cancelled",
      bookingId: held.bookingId,
      showingId: MATINEE,
      seats: ["F7", "F8"],
    });
  });

  test("knows a booking by its id in capitals too, and answers with the id as the database has it", async () => {
    const held = await hold(["F7"]);
    expect(await cancelHold(held.bookingId.toUpperCase())).toMatchObject({ state: "cancelled", bookingId: held.bookingId });
  });

  test("marks the booking and each of its seats cancelled", async () => {
    const held = await hold(["F7", "F8"]);
    await cancelHold(held.bookingId);
    expect(await stored(held.bookingId)).toMatchObject({
      booking: "Cancelled",
      seats: { F7: "Cancelled", F8: "Cancelled" },
      code: null,
      oneEnd: true,
    });
  });

  test("puts the seats back on sale at once", async () => {
    const first = await hold(["F7", "F8"]);
    await cancelHold(first.bookingId);

    const second = await hold(["F7", "F8"]);

    expect(await activeSeats(MATINEE)).toEqual({ F7: second.bookingId, F8: second.bookingId });
    // The cancelled hold stays as the record of a hold that ended.
    expect(await stored(first.bookingId)).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" } });
  });

  test("leaves a paid booking as it is, and says so with its code", async () => {
    const held = await hold(["F7", "F8"]);
    const paid = await confirmBooking(held.bookingId, PAYMENT);
    if (paid.state !== "confirmed") throw new Error(paid.state);
    const before = await everything();

    expect(await cancelHold(held.bookingId)).toEqual({
      state: "confirmed",
      code: paid.code,
      bookingId: held.bookingId,
      showingId: MATINEE,
      seats: ["F7", "F8"],
    });
    expect(await everything()).toBe(before);
  });

  test("finds nothing to give up in a hold already cancelled", async () => {
    const held = await hold(["F7"]);
    await cancelHold(held.bookingId);
    const before = await everything();
    expect(await cancelHold(held.bookingId)).toEqual({
      state: "ended",
      was: "cancelled",
      bookingId: held.bookingId,
      showingId: MATINEE,
      seats: ["F7"],
    });
    expect(await everything()).toBe(before);
  });

  test("finds nothing to give up in a hold that has run out, marked expired or not", async () => {
    const held = await hold(["F7"]);
    await runOut(held.bookingId);
    const expired = { state: "ended" as const, was: "expired" as const, bookingId: held.bookingId, showingId: MATINEE, seats: ["F7"] };
    const before = await everything();
    expect(await cancelHold(held.bookingId)).toEqual(expired);
    expect(await everything()).toBe(before);

    await hold(["A3"]);
    expect(await stored(held.bookingId)).toMatchObject({ booking: "Expired" });
    expect(await cancelHold(held.bookingId)).toEqual(expired);
  });

  test("knows no booking by an id none has, or by anything that isn't an id", async () => {
    expect(await cancelHold(NO_SUCH_BOOKING)).toEqual({ state: "not-found" });
    expect(await cancelHold("nope")).toEqual({ state: "not-found" });
  });

  test("given up and paid for at the same moment, it ends one way or the other, never between", async () => {
    for (let round = 0; round < 40; round++) {
      await emptyShowing();
      const held = await hold(["F7", "F8"]);

      // Each of the two is asked first in half the rounds.
      const asked =
        round % 2 === 0
          ? { paid: confirmBooking(held.bookingId, PAYMENT), cancelled: cancelHold(held.bookingId) }
          : { cancelled: cancelHold(held.bookingId), paid: confirmBooking(held.bookingId, PAYMENT) };
      const [paid, cancelled] = await Promise.all([asked.paid, asked.cancelled]);

      const now = await stored(held.bookingId);
      if (paid.state === "confirmed") {
        expect(cancelled).toMatchObject({ state: "confirmed", code: paid.code });
        expect(now).toMatchObject({ booking: "Confirmed", seats: { F7: "Confirmed", F8: "Confirmed" }, code: paid.code });
      } else {
        expect(paid).toEqual({ state: "cancelled", showingId: MATINEE, seats: ["F7", "F8"] });
        expect(cancelled).toMatchObject({ state: "cancelled" });
        expect(now).toMatchObject({ booking: "Cancelled", seats: { F7: "Cancelled", F8: "Cancelled" }, code: null });
      }
    }
  }, 60_000);
});
