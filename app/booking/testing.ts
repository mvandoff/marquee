// What the booking service's tests start from, and how they look at what it left in the database.
// Only tests import this.

import { bookingDays } from "~/data/calendar";
import { cinemas } from "~/data/cinemas";
import { showtimesAt, type Showtime } from "~/data/showtimes";
import { pool } from "../../db/pool";
import type { Payment } from "./checkout";

/** Every showing of the bookable week as the fixture has it, by id. */
const fixture = new Map(
  cinemas
    .flatMap((cinema) => bookingDays().flatMap((date) => showtimesAt(cinema, date)))
    .map((showtime) => [showtime.id, showtime]),
);

/** One of the fixture's showings. Throws when it has none with that id. */
export function fixtureShowtime(id: string): Showtime {
  const showtime = fixture.get(id);
  if (!showtime) throw new Error(`The fixture has no showing ${id}.`);
  return showtime;
}

/** Puts showings in the database with every seat free: the fixture's own by id, or any other given whole. */
export async function addShowtimes(...showtimes: (string | Showtime)[]): Promise<void> {
  for (const given of showtimes) {
    const showtime = typeof given === "string" ? fixtureShowtime(given) : given;
    await pool.query(
      `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        showtime.id,
        showtime.cinema.slug,
        showtime.film.slug,
        showtime.date,
        showtime.time,
        showtime.screen,
        showtime.room,
        showtime.price,
      ],
    );
  }
}

/** Sells seats the way the box office does: confirmed, with no booking. */
export async function sellAtBoxOffice(showtime: string, seats: string[]): Promise<void> {
  await pool.query(
    `INSERT INTO showtime_seats (showtime_id, seat_id, status)
     SELECT $1, seat_id, 'Confirmed' FROM unnest($2::text[]) AS seat_id`,
    [showtime, seats],
  );
}

/**
 * A hold made outside the service, or the record of one that ended: a booking and its seats in
 * the state given, the hold's end `endsIn` seconds from the database's own now. Returns its id.
 */
export async function claim(
  showtime: string,
  seats: string[],
  status: "Held" | "Expired" | "Cancelled" = "Held",
  endsIn = 600,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO bookings (showtime_id, status, held_until)
     VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING id`,
    [showtime, status, endsIn],
  );
  await pool.query(
    `INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status, held_until)
     SELECT $1, seat_id, $2, $3, now() + make_interval(secs => $4) FROM unnest($5::text[]) AS seat_id`,
    [showtime, rows[0].id, status, endsIn, seats],
  );
  return rows[0].id;
}

/**
 * Moves the end of a hold, in the booking and in its seats: `seconds` from the database's own
 * now, so a negative number is a hold that has run out without anything having marked it expired.
 */
export async function endHoldIn(bookingId: string, seconds: number): Promise<void> {
  await pool.query("UPDATE bookings SET held_until = now() + make_interval(secs => $2) WHERE id = $1", [bookingId, seconds]);
  // The same instant in both, as the service leaves them.
  await pool.query(
    "UPDATE showtime_seats SET held_until = (SELECT held_until FROM bookings WHERE id = $1) WHERE booking_id = $1",
    [bookingId],
  );
}

/** A hold whose time ran out a moment ago. */
export function runOut(bookingId: string): Promise<void> {
  return endHoldIn(bookingId, -1);
}

export type Stored = {
  /** The booking's own status. */
  booking: string;
  /** Each of its seats' status, by seat id. */
  seats: Record<string, string>;
  code: string | null;
  /** Whether the booking and every one of its seats say the same end of the hold, or all say none. */
  oneEnd: boolean;
  /** Whether that end is still to come. Null when there is none. */
  live: boolean | null;
};

/** A booking as the two tables have it, for asserting that every change reached both. */
export async function stored(bookingId: string): Promise<Stored | null> {
  const { rows } = await pool.query<{ status: string; code: string | null; live: boolean | null; ends: number }>(
    `SELECT status, code, held_until > now() AS live,
            (SELECT count(DISTINCT coalesce(held_until::text, 'none'))
               FROM (SELECT held_until FROM bookings WHERE id = $1
                     UNION ALL SELECT held_until FROM showtime_seats WHERE booking_id = $1) AS ends)::int AS ends
       FROM bookings WHERE id = $1`,
    [bookingId],
  );
  if (rows.length === 0) return null;
  const seats = await pool.query<{ seat_id: string; status: string }>(
    "SELECT seat_id, status FROM showtime_seats WHERE booking_id = $1 ORDER BY id",
    [bookingId],
  );
  return {
    booking: rows[0].status,
    seats: Object.fromEntries(seats.rows.map((row) => [row.seat_id, row.status])),
    code: rows[0].code,
    oneEnd: rows[0].ends === 1,
    live: rows[0].live,
  };
}

/** The seats of a showing that are held or sold right now, by the unique index's own rule, with who has each. */
export async function activeSeats(showtime: string): Promise<Record<string, string | null>> {
  const { rows } = await pool.query<{ seat_id: string; booking_id: string | null }>(
    "SELECT seat_id, booking_id FROM showtime_seats WHERE showtime_id = $1 AND status IN ('Held', 'Confirmed') ORDER BY seat_id",
    [showtime],
  );
  return Object.fromEntries(rows.map((row) => [row.seat_id, row.booking_id]));
}

export async function count(table: "bookings" | "showtime_seats" | "showtimes"): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`);
  return rows[0].count;
}

/** Every row of the two tables a booking lives in, as text: equal before and after means nothing changed. */
export async function everything(): Promise<string> {
  const tables = await Promise.all(
    ["SELECT * FROM bookings ORDER BY id", "SELECT * FROM showtime_seats ORDER BY id"].map((sql) => pool.query(sql)),
  );
  return JSON.stringify(tables.map((table) => table.rows));
}

/** A payment form filled in properly. */
export const PAYMENT: Payment = {
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  card: "4242 4242 4242 4242",
  expiry: "08/28",
  securityCode: "123",
};
