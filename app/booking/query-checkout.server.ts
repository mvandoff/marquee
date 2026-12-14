// The checkout the address describes, /showings/:id/checkout?seats=F7,F8: the page's stand-in
// until it opens on a booking's hold at /checkout/:bookingId. It holds nothing and writes
// nothing, and the change that moves the page onto real holds (createHold, getCheckout and
// confirmBooking in checkout.server.ts) removes this file whole.
//
// It reads the showing from the database, so the seats it refuses are the ones really taken.

import { EXAMPLE_BOOKING } from "~/data/bookings";
import { rooms } from "~/data/rooms";
import { checkPayment, HOLD_SECONDS, type Order, type Payment, type PaymentErrors } from "./checkout";
import { MAX_SEATS, parseSeats, seatsIn } from "./seats";
import type { Showing } from "./showings";
import { getShowing } from "./showings.server";

type QueryCheckout =
  /** The seats are the customer's until the hold runs out. */
  | { state: "held"; order: Order; secondsLeft: number }
  /** The hold ran out before they paid: the seats are back on sale. */
  | { state: "expired"; order: Order }
  /** Someone else booked some of the seats first. Send the customer back to the picker to see which. */
  | { state: "refused"; showing: Showing; kept: string[]; taken: string[] }
  /** The address names no seat in this room. Send the customer to the picker. */
  | { state: "empty"; showing: Showing };

/**
 * Checkout as it opens for a showing and the seats in the address. The hold's state comes from
 * the address too: `hold` is "expired", or the seconds left, or absent for a hold that has just
 * begun.
 */
export async function getCheckout(
  id: string,
  chosen: { seats: string | null; hold: string | null },
): Promise<QueryCheckout | null> {
  const showing = await getShowing(id);
  if (!showing) return null;

  const room = rooms[showing.room];
  const wanted = parseSeats(room, chosen.seats).slice(0, MAX_SEATS);
  if (wanted.length === 0) return { state: "empty", showing };

  const taken = wanted.filter((seat) => showing.taken.includes(seat));
  if (taken.length > 0) {
    return {
      state: "refused",
      showing,
      kept: wanted.filter((seat) => !taken.includes(seat)),
      taken,
    };
  }

  const seats = seatsIn(room, wanted);
  const order = { showing, seats, total: seats.length * showing.price };
  if (chosen.hold === "expired") return { state: "expired", order };

  const seconds = Number(chosen.hold);
  const secondsLeft =
    chosen.hold && Number.isFinite(seconds)
      ? Math.min(HOLD_SECONDS, Math.max(1, Math.round(seconds)))
      : HOLD_SECONDS;
  return { state: "held", order, secondsLeft };
}

/** Nothing typed yet. */
const EMPTY_PAYMENT: Payment = { name: "", email: "", card: "", expiry: "", securityCode: "" };

/** A form sent back with the mistakes people make: an email cut short, a digit-short card, no code. */
const MISTAKEN_PAYMENT: Payment = {
  name: "Alex Morgan",
  email: "alex.morgan@example",
  card: "4242 4242 424",
  expiry: "08/28",
  securityCode: "",
};

/**
 * What the customer had typed when the hold ran out, for the address `hold=expired`: a stand-in
 * for a form filled in while the clock ran down, which the page keeps for them.
 */
export const TYPED_WHEN_EXPIRED: Payment = {
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  card: "4242 4242 4242 4242",
  expiry: "08/28",
  securityCode: "",
};

/**
 * The checkout as the payment action sends it back, for an address to show without filling the
 * form in: `check` is "empty" for a form sent with nothing in it, or anything else for one sent
 * with mistakes. Null when the address doesn't ask for it.
 */
export function sentBack(check: string | null): { values: Payment; errors: PaymentErrors } | null {
  if (!check) return null;
  const values = check === "empty" ? EMPTY_PAYMENT : MISTAKEN_PAYMENT;
  return { values, errors: checkPayment(values) };
}

/**
 * Checks the form and answers with the fixture's example booking, whatever was entered: nothing
 * is held, charged or written.
 */
export async function placeBooking(
  _order: Order,
  payment: Payment,
): Promise<{ code: string } | { errors: PaymentErrors }> {
  const errors = checkPayment(payment);
  if (Object.keys(errors).length > 0) return { errors };
  return { code: EXAMPLE_BOOKING.code };
}
