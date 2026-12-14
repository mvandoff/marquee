// The seed against the fixtures it is made from: every showing of the seeded days, the seats
// each has sold, and the fixture's bookings as bookings that own their seats.

import { beforeAll, describe, expect, test } from "bun:test";
import { bookings } from "~/data/bookings";
import { SEEDED_DAYS } from "~/data/calendar";
import { cinemas } from "~/data/cinemas";
import { rooms } from "~/data/rooms";
import { showtimesAt, type Showtime } from "~/data/showtimes";
import { pool } from "./pool";
import { seed, type Seeded } from "./seed";
import { emptyTestDatabase } from "./testing";

const fixture: Showtime[] = cinemas.flatMap((cinema) => SEEDED_DAYS.flatMap((date) => showtimesAt(cinema, date)));
const booked = new Map(bookings.map((booking) => [booking.showing, booking.seats]));

/** The seats of a showing nobody can have: what the fixture sold, and what its bookings took. */
function expectedTaken(showtime: Showtime): string[] {
  return [...new Set([...showtime.taken, ...(booked.get(showtime.id) ?? [])])].sort();
}

let seeded: Seeded;

beforeAll(async () => {
  await emptyTestDatabase();
  seeded = await seed();
});

async function count(sql: string): Promise<number> {
  const { rows } = await pool.query<{ count: string }>(`SELECT count(*) FROM ${sql}`);
  return Number(rows[0].count);
}

describe("showings", () => {
  test("the fixture is the days this test was written for", () => {
    expect(cinemas).toHaveLength(8);
    expect(SEEDED_DAYS).toEqual([
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
    ]);
    expect(fixture).toHaveLength(2232);
    expect(new Set(fixture.map((showtime) => showtime.id)).size).toBe(2232);
  });

  test("every showing of the seeded days is there, at all 8 cinemas, as the fixture has it", async () => {
    const { rows } = await pool.query(
      "SELECT id, cinema_id, film_slug, date, time, screen, room, price_cents FROM showtimes ORDER BY id",
    );
    const expected = fixture
      .map((showtime) => ({
        id: showtime.id,
        cinema_id: showtime.cinema.slug,
        film_slug: showtime.film.slug,
        date: showtime.date,
        time: showtime.time,
        screen: showtime.screen,
        room: showtime.room,
        price_cents: showtime.price,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(rows).toEqual(expected);
  });

  test("each cinema has the same number, on each of the ten days", async () => {
    const { rows } = await pool.query<{ cinema_id: string; days: string; showings: string }>(
      "SELECT cinema_id, count(DISTINCT date) AS days, count(*) AS showings FROM showtimes GROUP BY cinema_id ORDER BY cinema_id",
    );
    expect(rows).toEqual(
      cinemas.map((cinema) => ({ cinema_id: cinema.slug, days: "10", showings: "279" })).sort((a, b) => (a.cinema_id < b.cinema_id ? -1 : 1)),
    );
  });

  test("the showing the app's examples use is one of them", async () => {
    const { rows } = await pool.query("SELECT * FROM showtimes WHERE id = 'broad-street-1218-2-1345'");
    expect(rows).toEqual([
      {
        id: "broad-street-1218-2-1345",
        cinema_id: "broad-street",
        film_slug: "dune-part-three",
        date: "2026-12-18",
        time: "13:45",
        screen: 2,
        room: "large",
        price_cents: 1250,
      },
    ]);
  });
});

describe("sold seats", () => {
  test("every showing has exactly the seats the fixture sold, and its bookings' seats, confirmed", async () => {
    const { rows } = await pool.query<{ showtime_id: string; seats: string[] }>(
      `SELECT showtime_id, array_agg(seat_id ORDER BY seat_id) AS seats
         FROM showtime_seats WHERE status = 'Confirmed' GROUP BY showtime_id`,
    );
    const inDatabase = new Map(rows.map((row) => [row.showtime_id, row.seats]));
    for (const showtime of fixture) {
      expect([showtime.id, inDatabase.get(showtime.id) ?? []]).toEqual([showtime.id, expectedTaken(showtime)]);
    }
    expect(rows.length).toBeLessThanOrEqual(fixture.length);
  });

  test("nothing is held, expired or cancelled: every seat row is a sale", async () => {
    expect(await count("showtime_seats WHERE status <> 'Confirmed'")).toBe(0);
    expect(await count("showtime_seats")).toBe(fixture.reduce((sum, showtime) => sum + expectedTaken(showtime).length, 0));
  });

  test("a sold-out showing has every seat of its room sold", async () => {
    const { rows } = await pool.query<{ room: string; sold: string }>(
      `SELECT room, count(*) AS sold FROM showtime_seats JOIN showtimes ON showtimes.id = showtime_id
        WHERE showtime_id = 'broad-street-1218-1-1945' GROUP BY room`,
    );
    expect(rows).toEqual([{ room: "large", sold: String(rooms.large.seats.length) }]);
  });

  test("every sold seat is a seat of its showing's room", async () => {
    const { rows } = await pool.query<{ room: keyof typeof rooms; seat_id: string }>(
      "SELECT DISTINCT room, seat_id FROM showtime_seats JOIN showtimes ON showtimes.id = showtime_id",
    );
    const stray = rows.filter((row) => !rooms[row.room].seats.some((seat) => seat.id === row.seat_id));
    expect(stray).toEqual([]);
  });

  test("a seat sold at the box office has no booking, and no seat is sold twice", async () => {
    const bookedSeats = bookings.reduce((sum, booking) => sum + booking.seats.length, 0);
    expect(await count("showtime_seats WHERE booking_id IS NOT NULL")).toBe(bookedSeats);
    expect(await count("(SELECT 1 FROM showtime_seats GROUP BY showtime_id, seat_id HAVING count(*) > 1) AS twice")).toBe(0);
  });
});

describe("bookings", () => {
  test("each of the fixture's bookings is a confirmed booking, as the fixture has it", async () => {
    const { rows } = await pool.query(
      `SELECT code, showtime_id, status, name, email, paid_cents, card_ending, held_until,
              to_char(booked_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD"T"HH24:MI:SS') AS booked_at
         FROM bookings ORDER BY code`,
    );
    expect(rows).toEqual(
      bookings
        .map((booking) => ({
          code: booking.code,
          showtime_id: booking.showing,
          status: "Confirmed",
          name: booking.name,
          email: booking.email,
          paid_cents: booking.paid,
          card_ending: booking.cardEnding,
          held_until: null,
          booked_at: booking.bookedAt,
        }))
        .sort((a, b) => (a.code < b.code ? -1 : 1)),
    );
  });

  test("each owns its seats, and no others", async () => {
    const { rows } = await pool.query(
      `SELECT code, showtime_seats.showtime_id, array_agg(seat_id ORDER BY seat_id) AS seats,
              array_agg(DISTINCT showtime_seats.status) AS statuses
         FROM bookings JOIN showtime_seats ON booking_id = bookings.id
        GROUP BY code, showtime_seats.showtime_id ORDER BY code`,
    );
    expect(rows).toEqual(
      bookings
        .map((booking) => ({
          code: booking.code,
          showtime_id: booking.showing,
          seats: [...booking.seats].sort(),
          statuses: ["Confirmed"],
        }))
        .sort((a, b) => (a.code < b.code ? -1 : 1)),
    );
  });

  test("the example ticket has F7 and F8 of its showing", async () => {
    const { rows } = await pool.query(
      `SELECT seat_id FROM showtime_seats JOIN bookings ON bookings.id = booking_id
        WHERE code = 'MQ7F-3K92' AND showtime_seats.showtime_id = 'broad-street-1218-2-1345' ORDER BY seat_id`,
    );
    expect(rows).toEqual([{ seat_id: "F7" }, { seat_id: "F8" }]);
  });
});

describe("a booking for seats the fixture also sold", () => {
  // None of the fixture's own bookings is for a seat its occupancy sold, so this one is made up:
  // two seats of a sold-out showing, where the occupancy has sold every seat of the room.
  const SOLD_OUT = "broad-street-1218-1-1945";
  const ticket = { ...bookings[0], code: "MQ4T-5S01", showing: SOLD_OUT, seats: ["F7", "F8"] };

  test("owns its seats, and the box office has the rest of the room", async () => {
    expect(fixture.find((showtime) => showtime.id === SOLD_OUT)?.taken).toHaveLength(rooms.large.seats.length);

    const result = await seed([ticket]);
    try {
      const { rows } = await pool.query<{ seat_id: string; code: string | null }>(
        `SELECT seat_id, code FROM showtime_seats LEFT JOIN bookings ON bookings.id = booking_id
          WHERE showtime_seats.showtime_id = $1 AND showtime_seats.status = 'Confirmed'`,
        [SOLD_OUT],
      );
      expect(rows).toHaveLength(rooms.large.seats.length);
      expect(new Set(rows.map((row) => row.seat_id)).size).toBe(rooms.large.seats.length);
      expect(rows.filter((row) => row.code === "MQ4T-5S01").map((row) => row.seat_id).sort()).toEqual(["F7", "F8"]);
      expect(rows.filter((row) => row.code !== null)).toHaveLength(2);
      expect(result).toEqual({ ...seeded, bookings: 1, seats: fixture.reduce((sum, showtime) => sum + showtime.taken.length, 0) });
    } finally {
      // Back to the fixture's own bookings for the tests below, whatever happened above.
      await seed();
    }
  }, 20_000);
});

describe("the seed as a whole", () => {
  test("says what it put in", async () => {
    expect(seeded).toEqual({
      showtimes: await count("showtimes"),
      bookings: await count("bookings"),
      seats: await count("showtime_seats"),
    });
    expect(seeded.showtimes).toBe(2232);
    expect(seeded.bookings).toBe(bookings.length);
  });

  /** Every row of every table, in order. */
  async function everything(): Promise<string> {
    const tables = await Promise.all(
      [
        "SELECT * FROM showtimes ORDER BY id",
        "SELECT * FROM bookings ORDER BY id",
        "SELECT * FROM showtime_seats ORDER BY id",
      ].map((sql) => pool.query(sql)),
    );
    return JSON.stringify(tables.map((table) => table.rows));
  }

  test("run again, leaves the database exactly as the first run did", async () => {
    const first = await everything();
    expect(await seed()).toEqual(seeded);
    expect(await everything()).toBe(first);
  });

  test("writes the same rows whatever today is", async () => {
    const first = await everything();
    const given = process.env.MARQUEE_TODAY;
    try {
      // A day whose week is seeded, one whose week runs past the seed, and one long after.
      for (const day of ["2026-12-15", "2026-12-17", "2027-01-20"]) {
        process.env.MARQUEE_TODAY = day;
        expect(await seed()).toEqual(seeded);
        expect(await everything()).toBe(first);
      }
    } finally {
      process.env.MARQUEE_TODAY = given;
    }
  }, 30_000);

  test("clears away whatever was booked since, so a rerun is always the same clean start", async () => {
    const first = await everything();
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO bookings (showtime_id, status, held_until)
       VALUES ('broad-street-1215-7-1745', 'Held', now() + interval '10 minutes') RETURNING id`,
    );
    await pool.query(
      `INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status, held_until)
       VALUES ('broad-street-1215-7-1745', 'A2', $1, 'Held', now() + interval '10 minutes')`,
      [rows[0].id],
    );

    await seed();
    expect(await everything()).toBe(first);
  });

  test("takes seconds", async () => {
    const started = performance.now();
    await seed();
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 20_000);
});
