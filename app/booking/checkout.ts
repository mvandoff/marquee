// Checkout: the hold on a booking's seats while the customer pays, what the payment form
// collects, and what the booking service answers at each step.
//
// Types and plain functions, as much use in the browser as on the server. Nothing here imports
// React Router. The service itself, which holds, confirms and cancels, is checkout.server.ts.

import type { RoomSeat } from "~/data/rooms";
import type { Showing } from "./showings";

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

/** What asking for a hold on seats comes to. Only "held" holds anything. */
export type HoldResult =
  /** The seats are the customer's until the hold runs out. */
  | {
      state: "held";
      bookingId: string;
      order: Order;
      /** When the hold ends: an instant, ISO 8601 in UTC. */
      heldUntil: string;
      /** By the database's clock, as everything about a hold's time is. */
      secondsLeft: number;
    }
  /**
   * Someone else has some of the seats, so none were held: `taken` names the ones they have,
   * `kept` the rest of what was asked for, which are still free.
   */
  | { state: "refused"; showing: Showing; kept: string[]; taken: string[] }
  /** No seat was asked for, or some of what was asked for is no seat of the room: `unknown` names those. */
  | { state: "invalid"; showing: Showing; unknown: string[] }
  /** More seats than one booking can hold. */
  | { state: "too-many"; showing: Showing; most: number }
  /** No showing has that id, or it is not on a day that can be booked. */
  | { state: "not-found" };

/**
 * What asking for a booking's seats again comes to: a hold of its own, as `createHold` answers,
 * unless the booking is paid for, which has its ticket instead.
 */
export type HoldAgain = HoldResult | { state: "already-confirmed"; code: string };

/** A booking as it stands, read by its id. */
export type Checkout = { bookingId: string; order: Order } & (
  /** The seats are the customer's until the hold runs out. `heldUntil` is an instant, ISO 8601 in UTC. */
  | { state: "held"; heldUntil: string; secondsLeft: number }
  /**
   * The hold ran out before they paid: the seats are back on sale. `taken` names the ones someone
   * else has since, `kept` the rest, which could be held again.
   */
  | { state: "expired"; kept: string[]; taken: string[] }
  /** The customer gave the seats up. */
  | { state: "cancelled" }
  /** Paid for: `code` opens its ticket. */
  | { state: "confirmed"; code: string }
);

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

/** What paying for a held booking comes to. Only "confirmed" changes anything. */
export type Confirmation =
  | {
      state: "confirmed";
      bookingId: string;
      /** What the customer quotes at the door, and the address of the ticket. */
      code: string;
      showingId: string;
      /** In the order they sit in the room. */
      seats: string[];
      /** In cents. */
      paid: number;
      /** When it was confirmed: an instant, ISO 8601 in UTC. */
      bookedAt: string;
    }
  /** The form has mistakes. The hold stands as it was. */
  | { state: "invalid"; errors: PaymentErrors }
  /** The hold ran out first: nothing was sold. It says which showing and seats the hold was for. */
  | { state: "expired"; showingId: string; seats: string[] }
  /** The customer had given the seats up. */
  | { state: "cancelled"; showingId: string; seats: string[] }
  /** It was paid for before: `code` is the ticket it already has. */
  | { state: "already-confirmed"; code: string }
  | { state: "not-found" };

/**
 * What giving up a hold comes to. A booking that was found says its own id, as the database has
 * it, and which showing and seats it was for.
 */
export type Cancellation =
  /** The seats are back on sale. */
  | { state: "cancelled"; bookingId: string; showingId: string; seats: string[] }
  /** There was no hold left to give up: it had run out, or been cancelled before. */
  | { state: "ended"; was: "expired" | "cancelled"; bookingId: string; showingId: string; seats: string[] }
  /** Paid for, so not a hold any more: it stays as it is. */
  | { state: "confirmed"; code: string; bookingId: string; showingId: string; seats: string[] }
  | { state: "not-found" };

/** Whether a value can be a booking's id at all: a UUID, as the database makes them. */
export function isBookingId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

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

/**
 * What is wrong with each field, said so the customer can put it right, given which day is today
 * (a card that expired last month is refused). Empty when nothing is.
 */
export function checkPayment(payment: Payment, today: string): PaymentErrors {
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
  else if (`20${expiry[2]}-${expiry[1].padStart(2, "0")}` < today.slice(0, 7))
    errors.expiry = "This card has expired. Use another one.";

  const code = payment.securityCode.trim();
  if (!code) errors.securityCode = "Enter the security code: 3 digits on the back, or 4 on the front.";
  else if (!/^\d{3,4}$/.test(code))
    errors.securityCode = `A security code has 3 or 4 digits. This one has ${code.replace(/\D/g, "").length}.`;

  return errors;
}

/**
 * The expiration date field as the customer types or pastes into it: "MM/YY", with the slash put
 * in after a two-digit month and never doubled, so "0828", "08/28" and "8/28" all come out as
 * dates Pay takes. `caret` is where the caret is in `value`, and `inputType` what was just done
 * (an InputEvent's). Only what was put in is shaped: a deletion stands, so the slash can be taken
 * out, and so does anything but digits and slashes, for Pay to say what is wrong with it.
 */
export function shapeExpiry(
  value: string,
  caret: number,
  inputType: string | undefined,
): { value: string; caret: number } {
  if (!inputType?.startsWith("insert") || !/^[\d\s/]*$/.test(value)) return { value, caret };

  const compact = value.replace(/\s/g, "");
  const digits = compact.replace(/\D/g, "");
  const slash = compact.indexOf("/");
  // A lone first digit waits: the month may be "8/", written with its own slash.
  if (slash === -1 && digits.length < 2) return { value: digits, caret: digits.length };
  // The month is what was written before the slash, when that is no more than two digits.
  const month = slash !== -1 && slash <= 2 ? compact.slice(0, slash) : digits.slice(0, 2);
  const shaped = `${month}/${digits.slice(month.length)}`;

  // The caret stays after the same digits it was after, and after the slash once the month is whole.
  const before = value.slice(0, caret);
  const digitsBefore = before.replace(/\D/g, "").length;
  const pastSlash = digitsBefore > month.length || (digitsBefore === month.length && (before.includes("/") || month.length === 2));
  return { value: shaped, caret: digitsBefore + (pastSlash ? 1 : 0) };
}

/** The last four digits of a card number that `checkPayment` has passed: all of it a booking keeps. */
export function cardEnding(card: string): string {
  return card.replace(/\D/g, "").slice(-4);
}
