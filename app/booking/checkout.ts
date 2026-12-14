// Checkout: the order for a showing and its seats, the hold on those seats while the customer
// pays, and placing the booking.
//
// A stub over the fixtures: nothing is held, charged or written. It imports nothing from React
// Router, and its functions are the ones the real booking service would stand behind.

import { EXAMPLE_BOOKING } from "~/data/bookings";
import { TODAY } from "~/data/calendar";
import { rooms, type RoomSeat } from "~/data/rooms";
import { MAX_SEATS, parseSeats, seatsIn } from "./seats";
import { getShowing, type Showing } from "./showings";

/** How long seats are held once the customer continues to checkout. */
export const HOLD_SECONDS = 10 * 60;

/** From here down, the time left is said in the exit sign's colour. */
export const HOLD_ENDING_SECONDS = 60;

export type Order = {
  showing: Showing;
  /** In the order they sit in the room. */
  seats: RoomSeat[];
  /** In cents. */
  total: number;
};

export type Checkout =
  /** The seats are the customer's until the hold runs out. */
  | { state: "held"; order: Order; secondsLeft: number }
  /** The hold ran out before they paid: the seats are back on sale. */
  | { state: "expired"; order: Order }
  /** Someone else booked some of the seats first. Send the customer back to the picker to see which. */
  | { state: "refused"; showing: Showing; kept: string[]; taken: string[] }
  /** The address names no seat in this room. Send the customer to the picker. */
  | { state: "empty"; showing: Showing };

/**
 * Checkout as it opens for a showing and the seats in the address. In the stub the hold's state
 * comes from the address too: `hold` is "expired", or the seconds left, or absent for a hold
 * that has just begun. The real service would read it from the hold itself.
 */
export async function getCheckout(
  id: string,
  chosen: { seats: string | null; hold: string | null },
): Promise<Checkout | null> {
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

/** What the checkout form collects. Every value as typed. */
export type Payment = {
  name: string;
  email: string;
  card: string;
  /** "08/28" */
  expiry: string;
  securityCode: string;
};

export type PaymentErrors = Partial<Record<keyof Payment, string>>;

/**
 * What this email address lacks, said about this one rather than email addresses in general, or
 * undefined when it looks whole.
 */
function emailMistake(email: string): string | undefined {
  if (/\s/.test(email)) return "An email address has no spaces in it.";
  const at = email.indexOf("@");
  if (at === -1) return "This has no @. An email address looks like name@example.com.";
  if (email.indexOf("@", at + 1) !== -1) return "This has two @s. An email address has one.";
  const [name, place] = [email.slice(0, at), email.slice(at + 1)];
  if (!name) return "Add the part before the @, like name@example.com.";
  if (!place) return "Add the part after the @, like example.com.";
  if (!/^[^.]+(\.[^.]+)+$/.test(place)) return "The part after the @ needs a dot, like example.com.";
  return undefined;
}

/** What is wrong with each field, said so the customer can put it right. Empty when nothing is. */
export function checkPayment(payment: Payment): PaymentErrors {
  const errors: PaymentErrors = {};

  if (!payment.name.trim()) errors.name = "Enter the name the booking is under.";

  const email = payment.email.trim();
  const emailWrong = email ? emailMistake(email) : "Enter an email address. We send the tickets to it.";
  if (emailWrong) errors.email = emailWrong;

  const card = payment.card.replace(/[\s-]/g, "");
  if (!card) errors.card = "Enter the long number on the front of the card.";
  else if (!/^\d+$/.test(card)) errors.card = "A card number is digits only.";
  else if (card.length < 13 || card.length > 19)
    errors.card = `A card number has 13 to 19 digits. This one has ${card.length}.`;

  const expiry = /^\s*(\d{1,2})\s*\/\s*(\d{2})\s*$/.exec(payment.expiry);
  if (!payment.expiry.trim()) errors.expiry = "Enter the expiration date on the card.";
  else if (!expiry || Number(expiry[1]) < 1 || Number(expiry[1]) > 12)
    errors.expiry = "Write the expiration date as month and year, like 08/28.";
  else if (`20${expiry[2]}-${expiry[1].padStart(2, "0")}` < TODAY.slice(0, 7))
    errors.expiry = "This card has expired. Use another one.";

  const code = payment.securityCode.trim();
  if (!code) errors.securityCode = "Enter the security code: 3 digits on the back, or 4 on the front.";
  else if (!/^\d{3,4}$/.test(code))
    errors.securityCode = `A security code has 3 or 4 digits. This one has ${code.replace(/\D/g, "").length}.`;

  return errors;
}

/** Nothing typed yet. */
export const EMPTY_PAYMENT: Payment = { name: "", email: "", card: "", expiry: "", securityCode: "" };

/** A form sent back with the mistakes people make: an email cut short, a digit-short card, no code. */
const MISTAKEN_PAYMENT: Payment = {
  name: "Alex Morgan",
  email: "alex.morgan@example",
  card: "4242 4242 424",
  expiry: "08/28",
  securityCode: "",
};

export type SentBack = { values: Payment; errors: PaymentErrors };

/**
 * What the customer had typed when the hold ran out, for the address `hold=expired`: the stub's
 * stand-in for a form filled in while the clock ran down, which the page keeps for them.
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
 * with mistakes. Null when the address doesn't ask for it. A fixture, like `hold`.
 */
export function sentBack(check: string | null): SentBack | null {
  if (!check) return null;
  const values = check === "empty" ? EMPTY_PAYMENT : MISTAKEN_PAYMENT;
  return { values, errors: checkPayment(values) };
}

/**
 * Takes payment and confirms the booking. The stub charges nothing and always answers with the
 * fixture's example booking; the real service is where a seat is finally sold, once.
 */
export async function placeBooking(
  _order: Order,
  payment: Payment,
): Promise<{ code: string } | { errors: PaymentErrors }> {
  const errors = checkPayment(payment);
  if (Object.keys(errors).length > 0) return { errors };
  return { code: EXAMPLE_BOOKING.code };
}
