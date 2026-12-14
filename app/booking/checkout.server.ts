// The booking service: holding seats for a showing while the customer pays, confirming the
// booking when they have, and putting the seats back on sale when they give them up.
//
// This is where a seat is sold, once. Three things keep it to once:
//
// - The database's unique index (`showtime_seats_one_active`) lets a seat of a showing be held or
//   sold by one booking at a time, whatever this code does. Nothing here can get round it.
// - Everyone who asks for seats at a showing does so one at a time, behind a lock on the showing's
//   row. So a party gets all of its seats or none, is told exactly which had gone, and two parties
//   after overlapping seats can never be left waiting on each other.
// - A booking and its seats always change together, in one transaction, and anything that changes
//   a booking locks the booking's row before it touches the seats.
//
// A hold's time is kept by the database's clock alone: when it ends, whether it has, and how long
// is left are all worked out there, never from this server's clock.
//
// Nothing here imports React Router: a loader or action is a thin wrapper over one of these
// functions, and so is each route of the JSON API.

import { today } from "~/data/clock.server";
import { rooms, type RoomSize } from "~/data/rooms";
import { pool, transaction, type Transaction } from "../../db/pool";
import {
  cardEnding,
  checkPayment,
  HOLD_SECONDS,
  isBookingId,
  type Cancellation,
  type Checkout,
  type Confirmation,
  type HoldAgain,
  type HoldResult,
  type Payment,
} from "./checkout";
import { chooseSeats, MAX_SEATS, seatsIn } from "./seats";
import { withFree, withTaken } from "./showings";
import { findShowing, getShowing, type Database } from "./showings.server";
import { newTicketCode } from "./tickets";

/** The whole seconds left before `held_until`, by the database's clock: the last part of a second counts as one. */
const SECONDS_LEFT = "ceil(extract(epoch FROM held_until - now()))::int";

/**
 * Holds seats at a showing for `HOLD_SECONDS`, all of them or none. When someone else has any of
 * them, nothing is held and the answer names exactly which were taken and which were still free.
 *
 * `giveUp` is the booking the customer already holds seats under, when they have one: a hold with
 * time left at this showing is given up for the new one in the same transaction, so its seats are
 * theirs to ask for again and never count as taken. They move from one set of seats to the other
 * whole: refused, they keep the old hold as it was, and held, they never keep both. Anything else
 * the id names (no booking, another showing's, one that is paid for or has ended) is left alone.
 */
export async function createHold(showingId: string, seatIds: string[], giveUp?: string | null): Promise<HoldResult> {
  // What is being asked for is checked before anything is locked.
  const asked = await getShowing(showingId);
  if (!asked) return { state: "not-found" };
  const room = rooms[asked.room];
  const choice = chooseSeats(room, seatIds);
  if (!choice.ok) {
    return choice.why === "too-many"
      ? { state: "too-many", showing: asked, most: MAX_SEATS }
      : { state: "invalid", showing: asked, unknown: choice.unknown };
  }
  const wanted = choice.seats;

  return transaction(async (tx) => {
    // One party at a time at this showing, from here to the end of the transaction. Other
    // showings are not kept waiting, and nor is anyone only looking at this one.
    await tx.query("SELECT id FROM showtimes WHERE id = $1 FOR UPDATE", [showingId]);

    // Holds that have run out give their seats up now, so they can't stand in this one's way.
    // Bookings before seats, as everywhere.
    await tx.query("UPDATE bookings SET status = 'Expired' WHERE showtime_id = $1 AND status = 'Held' AND held_until <= now()", [
      showingId,
    ]);
    await tx.query(
      "UPDATE showtime_seats SET status = 'Expired' WHERE showtime_id = $1 AND status = 'Held' AND held_until <= now()",
      [showingId],
    );

    // The customer's own hold, kept to this transaction: paying for it or cancelling it waits.
    // Only a booking at this showing is theirs here, and nothing at another showing is locked,
    // so no one there is kept waiting and no two showings can wait on each other.
    const own = giveUp ? await lockBooking(giveUp, tx, showingId) : null;
    const mine = own && stateOf(own) === "held" ? own.seats : [];

    // Read behind the lock, in a statement of its own, so it sees every hold made before this one.
    const showing = await findShowing(showingId, tx);
    if (!showing) return { state: "not-found" };
    const taken = wanted.filter((seat) => showing.taken.includes(seat) && !mine.includes(seat));
    if (taken.length > 0) {
      return { state: "refused", showing, kept: wanted.filter((seat) => !taken.includes(seat)), taken };
    }

    // The old hold goes only now that the new one is certain. Bookings before seats, as everywhere.
    if (own && mine.length > 0) {
      await tx.query("UPDATE bookings SET status = 'Cancelled' WHERE id = $1", [own.id]);
      await tx.query("UPDATE showtime_seats SET status = 'Cancelled' WHERE booking_id = $1 AND status = 'Held'", [own.id]);
    }

    // The booking and its seats in one statement, with one end between them. Should this code
    // ever be wrong about a seat being free, the unique index refuses the statement and the
    // transaction ends with nothing held.
    const { rows } = await tx.query<{ id: string; held_until: Date; seconds_left: number }>(
      `WITH hold AS (
         INSERT INTO bookings (showtime_id, status, held_until)
         VALUES ($1, 'Held', now() + make_interval(secs => $2))
         RETURNING id, held_until
       ), seats AS (
         INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status, held_until)
         SELECT $1, seat_id, hold.id, 'Held', hold.held_until FROM hold, unnest($3::text[]) AS seat_id
       )
       SELECT id, held_until, ${SECONDS_LEFT} AS seconds_left FROM hold`,
      [showingId, HOLD_SECONDS, wanted],
    );
    const hold = rows[0];

    const seats = seatsIn(room, wanted);
    return {
      state: "held",
      bookingId: hold.id,
      order: { showing: withTaken(withFree(showing, mine), wanted), seats, total: seats.length * showing.price },
      heldUntil: hold.held_until.toISOString(),
      secondsLeft: hold.seconds_left,
    };
  });
}

/**
 * Holds a booking's seats afresh, as a booking of its own: what the customer asks for when their
 * hold ran out before they paid. A hold that still has time left gives way to the new one, so a
 * page whose clock ran a second ahead of the database's is not refused its own seats. A booking
 * that is paid for holds nothing: it has its ticket.
 */
export async function holdAgain(bookingId: string): Promise<HoldAgain> {
  const booking = await findBooking(bookingId);
  if (!booking) return { state: "not-found" };
  if (booking.status === "Confirmed") return { state: "already-confirmed", code: booking.code! };
  return createHold(booking.showtime_id, booking.seats, booking.id);
}

/**
 * The seats a booking holds at a showing right now: the ones that are this customer's own there.
 * None unless it is a hold with time left, at that showing.
 */
export async function heldSeats(bookingId: string, showingId: string): Promise<string[]> {
  const booking = await findBooking(bookingId);
  return booking && booking.showtime_id === showingId && stateOf(booking) === "held" ? booking.seats : [];
}

/** A booking with its seats and its showing's room and price, and whether its hold's end is still to come. */
const BOOKING = `
  SELECT bookings.id, bookings.showtime_id, bookings.status, bookings.code, bookings.held_until, bookings.paid_cents,
         bookings.held_until > now() AS live, ${SECONDS_LEFT} AS seconds_left,
         showtimes.room, showtimes.price_cents,
         ARRAY(SELECT seat_id FROM showtime_seats WHERE booking_id = bookings.id) AS seats
    FROM bookings JOIN showtimes ON showtimes.id = bookings.showtime_id
   WHERE bookings.id = $1`;

type BookingRow = {
  id: string;
  showtime_id: string;
  status: "Held" | "Confirmed" | "Expired" | "Cancelled";
  code: string | null;
  held_until: Date | null;
  /** What was paid, once it is confirmed. */
  paid_cents: number | null;
  live: boolean | null;
  seconds_left: number | null;
  room: RoomSize;
  price_cents: number;
  seats: string[];
};

/** How a booking stands. A hold that has run out is expired from that moment, marked so or not. */
function stateOf(booking: BookingRow): Checkout["state"] {
  if (booking.status === "Held") return booking.live ? "held" : "expired";
  return booking.status === "Confirmed" ? "confirmed" : booking.status === "Cancelled" ? "cancelled" : "expired";
}

/** A booking's seat ids, in the order they sit in the room. */
function seatIdsOf(booking: BookingRow): string[] {
  return seatsIn(rooms[booking.room], booking.seats).map((seat) => seat.id);
}

/** Reads a booking. Null for an id no booking has, or that is no id at all. */
async function findBooking(id: string, db: Database = pool): Promise<BookingRow | null> {
  if (!isBookingId(id)) return null;
  const { rows } = await db.query<BookingRow>(BOOKING, [id]);
  return rows[0] ?? null;
}

/**
 * Reads a booking and keeps it to this transaction until it ends: whoever else would confirm,
 * cancel or expire it waits, and then sees what this transaction did. Given a showing, only a
 * booking at that showing is read and locked: any other is null, and left as it is.
 */
async function lockBooking(id: string, tx: Transaction, showingId?: string): Promise<BookingRow | null> {
  if (!isBookingId(id)) return null;
  const { rows } = showingId
    ? await tx.query<BookingRow>(`${BOOKING} AND bookings.showtime_id = $2 FOR UPDATE OF bookings`, [id, showingId])
    : await tx.query<BookingRow>(`${BOOKING} FOR UPDATE OF bookings`, [id]);
  return rows[0] ?? null;
}

/** A booking as it stands, by its id: what checkout opens on. Null when there is no such booking. */
export async function getCheckout(bookingId: string): Promise<Checkout | null> {
  const booking = await findBooking(bookingId);
  const showing = booking && (await findShowing(booking.showtime_id));
  if (!booking || !showing) return null;

  const seats = seatsIn(rooms[showing.room], booking.seats);
  const state = stateOf(booking);
  // Paid for, the total is what was paid then, whatever a seat costs now.
  const total = state === "confirmed" ? booking.paid_cents! : seats.length * showing.price;
  const found = { bookingId: booking.id, order: { showing, seats, total } };
  if (state === "held") {
    return { ...found, state, heldUntil: booking.held_until!.toISOString(), secondsLeft: booking.seconds_left! };
  }
  if (state === "confirmed") return { ...found, state, code: booking.code! };
  if (state === "cancelled") return { ...found, state };
  // A hold that has ended no longer counts in `showing.taken`: what is there is someone else's.
  const ids = seats.map((seat) => seat.id);
  const taken = ids.filter((seat) => showing.taken.includes(seat));
  return { ...found, state, kept: ids.filter((seat) => !taken.includes(seat)), taken };
}

/** How many codes a confirmation draws before it gives up. With a billion codes, the second draw is already rare. */
const CODE_DRAWS = 5;

/** Postgres's code for a row that would break a unique constraint. */
const UNIQUE_VIOLATION = "23505";

function isCodeTaken(error: unknown): boolean {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === UNIQUE_VIOLATION && constraint === "bookings_code_key";
}

/**
 * Takes payment for a held booking and confirms it: the seats are sold, and the booking gets the
 * code its ticket is found by. Only a hold with time left is confirmed. The form is checked
 * first, and a form with mistakes leaves the hold as it was. Nothing is charged: this is where
 * the payment provider would be asked.
 *
 * `drawCode` is for tests, which need to say what the next code will be.
 */
export async function confirmBooking(
  bookingId: string,
  payment: Payment,
  drawCode: () => string = newTicketCode,
): Promise<Confirmation> {
  const errors = checkPayment(payment, today());
  if (Object.keys(errors).length > 0) return { state: "invalid", errors };

  return transaction(async (tx) => {
    const booking = await lockBooking(bookingId, tx);
    if (!booking) return { state: "not-found" };
    const state = stateOf(booking);
    if (state === "confirmed") return { state: "already-confirmed", code: booking.code! };
    const seats = seatIdsOf(booking);
    if (state !== "held") return { state, showingId: booking.showtime_id, seats };

    await tx.query("UPDATE showtime_seats SET status = 'Confirmed', held_until = NULL WHERE booking_id = $1 AND status = 'Held'", [
      booking.id,
    ]);
    const paid = seats.length * booking.price_cents;

    // A code another booking already has would break the unique constraint on it, and an error
    // ends a Postgres transaction. So each draw is tried behind a savepoint: a taken code undoes
    // only that try, the seats stay confirmed and the booking stays locked, and the next draw
    // goes again.
    for (let draw = 0; draw < CODE_DRAWS; draw++) {
      const code = drawCode();
      await tx.query("SAVEPOINT code");
      try {
        const { rows } = await tx.query<{ booked_at: Date }>(
          `UPDATE bookings
              SET status = 'Confirmed', held_until = NULL, code = $2, name = $3, email = $4,
                  paid_cents = $5, card_ending = $6, booked_at = now()
            WHERE id = $1
        RETURNING booked_at`,
          [booking.id, code, payment.name.trim(), payment.email.trim(), paid, cardEnding(payment.card)],
        );
        return {
          state: "confirmed",
          bookingId: booking.id,
          code,
          showingId: booking.showtime_id,
          seats,
          paid,
          bookedAt: rows[0].booked_at.toISOString(),
        };
      } catch (error) {
        if (!isCodeTaken(error)) throw error;
        await tx.query("ROLLBACK TO SAVEPOINT code");
      }
    }
    // Thrown, so the transaction rolls back and the hold stands as it was.
    throw new Error(`No free booking code in ${CODE_DRAWS} draws.`);
  });
}

/**
 * Gives up a hold, so its seats are back on sale at once. Only a hold with time left is cancelled:
 * a booking that is paid for, or whose hold has already ended, stays as it is.
 */
export async function cancelHold(bookingId: string): Promise<Cancellation> {
  return transaction(async (tx) => {
    const booking = await lockBooking(bookingId, tx);
    if (!booking) return { state: "not-found" };
    const found = { bookingId: booking.id, showingId: booking.showtime_id, seats: seatIdsOf(booking) };
    const state = stateOf(booking);
    if (state === "confirmed") return { state, code: booking.code!, ...found };
    if (state !== "held") return { state: "ended", was: state, ...found };

    await tx.query("UPDATE bookings SET status = 'Cancelled' WHERE id = $1", [booking.id]);
    await tx.query("UPDATE showtime_seats SET status = 'Cancelled' WHERE booking_id = $1 AND status = 'Held'", [booking.id]);
    return { state: "cancelled", ...found };
  });
}
