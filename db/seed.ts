// Fills the database from the fixtures in app/data: every showing of the seeded days at every
// cinema (13 to 22 December 2026, whatever today is), the seats of each already sold, and the fixture's bookings.
//
// It empties the three tables first, in the same transaction, so a run always ends in the same
// rows, whatever was there before.

import { bookings, type BookingRecord } from "~/data/bookings";
import { SEEDED_DAYS } from "~/data/calendar";
import { cinemas, TIME_ZONE } from "~/data/cinemas";
import { showtimesAt } from "~/data/showtimes";
import { transaction } from "./pool";

export type Seeded = { showtimes: number; bookings: number; seats: number };

/** Rows to a statement: enough to seed in a second or two, few enough to keep each statement small. */
const BATCH = 10_000;

function batches<T>(rows: T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / BATCH) }, (_, i) => rows.slice(i * BATCH, (i + 1) * BATCH));
}

/** Seeds the fixture's bookings, or the ones given in their place. */
export async function seed(tickets: BookingRecord[] = bookings): Promise<Seeded> {
  const showtimes = cinemas.flatMap((cinema) => SEEDED_DAYS.flatMap((date) => showtimesAt(cinema, date)));

  // A booking owns its seats, so the seats sold at the box office are the rest of what a showing has sold.
  const booked = new Set(tickets.flatMap((booking) => booking.seats.map((seat) => `${booking.showing} ${seat}`)));
  const boxOffice = showtimes.flatMap((showtime) =>
    showtime.taken.filter((seat) => !booked.has(`${showtime.id} ${seat}`)).map((seat) => ({ showtime: showtime.id, seat })),
  );

  return transaction(async (tx) => {
    await tx.query("TRUNCATE showtime_seats, bookings, showtimes RESTART IDENTITY");

    for (const batch of batches(showtimes)) {
      await tx.query(
        `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[], $5::time[], $6::smallint[], $7::text[], $8::integer[])`,
        [
          batch.map((showtime) => showtime.id),
          batch.map((showtime) => showtime.cinema.slug),
          batch.map((showtime) => showtime.film.slug),
          batch.map((showtime) => showtime.date),
          batch.map((showtime) => showtime.time),
          batch.map((showtime) => showtime.screen),
          batch.map((showtime) => showtime.room),
          batch.map((showtime) => showtime.price),
        ],
      );
    }

    for (const booking of tickets) {
      // The id is made from the code, so it is the same on every run. The fixture's time is the cinema's local time.
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO bookings (id, showtime_id, code, status, name, email, paid_cents, card_ending, booked_at, created_at)
         SELECT md5($2)::uuid, $1, $2, 'Confirmed', $3, $4, $5, $6, at, at
           FROM (SELECT $7::timestamp AT TIME ZONE $8 AS at) AS booked
         RETURNING id`,
        [booking.showing, booking.code, booking.name, booking.email, booking.paid, booking.cardEnding, booking.bookedAt, TIME_ZONE],
      );
      await tx.query(
        `INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status)
         SELECT $1, seat_id, $2, 'Confirmed' FROM unnest($3::text[]) AS seat_id`,
        [booking.showing, rows[0].id, booking.seats],
      );
    }

    for (const batch of batches(boxOffice)) {
      await tx.query(
        `INSERT INTO showtime_seats (showtime_id, seat_id, status)
         SELECT showtime_id, seat_id, 'Confirmed' FROM unnest($1::text[], $2::text[]) AS sold (showtime_id, seat_id)`,
        [batch.map((sold) => sold.showtime), batch.map((sold) => sold.seat)],
      );
    }

    return {
      showtimes: showtimes.length,
      bookings: tickets.length,
      seats: boxOffice.length + tickets.reduce((sum, booking) => sum + booking.seats.length, 0),
    };
  });
}
