// A ticket, read from the database: a confirmed booking found by the code the customer was given.
//
// Nothing here imports React Router, and the `.server` in the name keeps the database out of the
// browser's bundle.

import { TIME_ZONE } from "~/data/cinemas";
import { rooms } from "~/data/rooms";
import { pool } from "../../db/pool";
import { seatsIn } from "./seats";
import { findShowing } from "./showings.server";
import { tidyCode, wayIn, type Ticket } from "./tickets";

type Row = {
  showtime_id: string;
  code: string;
  name: string;
  email: string;
  paid_cents: number;
  card_ending: string;
  booked_at: string;
  seats: string[];
};

/** The ticket for a booking code, however it was typed, or null when no confirmed booking has it. */
export async function getTicket(code: string): Promise<Ticket | null> {
  const { rows } = await pool.query<Row>(
    `SELECT showtime_id, code, name, email, paid_cents, card_ending,
            to_char(booked_at AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI:SS') AS booked_at,
            ARRAY(SELECT seat_id FROM showtime_seats WHERE booking_id = bookings.id AND status = 'Confirmed') AS seats
       FROM bookings
      WHERE code = $1 AND status = 'Confirmed'`,
    [tidyCode(code), TIME_ZONE],
  );
  const booking = rows[0];
  const showing = booking && (await findShowing(booking.showtime_id));
  if (!booking || !showing) return null;

  const room = rooms[showing.room];
  const seats = seatsIn(room, booking.seats);
  return {
    code: booking.code,
    showing,
    seats,
    way: wayIn(room, seats),
    name: booking.name,
    email: booking.email,
    paid: booking.paid_cents,
    cardEnding: booking.card_ending,
    bookedAt: booking.booked_at,
  };
}
