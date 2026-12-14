// Tickets: what a confirmed booking's ticket holds, the code the customer is given for it, and
// the way from the door to its seats.
//
// Plain functions and types. Nothing here imports React Router. A ticket is read from the
// database in tickets.server.ts.

import type { Room, RoomSeat } from "~/data/rooms";
import { list } from "./format";
import type { Showing } from "./showings";

/** How to get from the door to the seats, as the room's plan supports it. */
export type WayIn = {
  /** The aisle whose door is nearest the seats, by its index in `room.aisles`. */
  aisle: number;
  /** The row the way leads to, by its index from the front. */
  row: number;
  /** "Way in on the left" */
  door: string;
  /** "Take the left aisle to row F. F7 and F8 are the third and fourth seats in from the aisle." */
  directions: string;
};

export type Ticket = {
  /** What the door scans. */
  code: string;
  showing: Showing;
  /** In the order they sit in the room. */
  seats: RoomSeat[];
  way: WayIn;
  name: string;
  email: string;
  /** In cents. */
  paid: number;
  cardEnding: string;
  /** ISO 8601, the cinema's local time. */
  bookedAt: string;
};

/** A code as it is stored, however it was typed: "mq7f 3k92" becomes "MQ7F-3K92". */
export function tidyCode(value: string): string {
  const plain = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return plain.length === 8 ? `${plain.slice(0, 4)}-${plain.slice(4)}` : plain;
}

/** What a code is spelled in: capitals and digits, without the four that read as each other (0 and O, 1 and I). */
const CODE_CHARACTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * A new booking code, "MQ7F-3K92": MQ and six characters drawn at random, over a billion codes
 * in all. Nothing here knows which are in use: the booking that takes one finds out, and draws
 * again if it is taken.
 */
export function newTicketCode(): string {
  // 32 characters, so each byte's low five bits choose one evenly.
  const drawn = [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => CODE_CHARACTERS[byte & 31]).join("");
  return `MQ${drawn.slice(0, 2)}-${drawn.slice(2)}`;
}

const ordinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function ordinal(n: number): string {
  return ordinals[n - 1] ?? `${n}th`;
}

/**
 * The way from the door to the seats, from nothing but the room's plan: every room has a door at
 * the foot of each aisle in its back wall, and rows lettered at the aisle's end. So: which door
 * (the one at the foot of the aisle nearest the seats), which row, and, when the seats sit side
 * by side, how far in from the aisle they start, counted as a customer counts them, seat by seat.
 */
export function wayIn(room: Room, seats: RoomSeat[]): WayIn {
  const from = Math.min(...seats.map((seat) => seat.x));
  const to = Math.max(...seats.map((seat) => seat.x + 1));
  const distance = (x: number) => Math.min(Math.abs(x - from), Math.abs(x - to));
  const aisle = room.aisles.reduce((best, x, index) => (distance(x) < distance(room.aisles[best]) ? index : best), 0);
  const aisleX = room.aisles[aisle];
  const side =
    room.aisles.length === 1 ? null : Math.abs(aisleX - room.width / 2) < 1 ? "middle" : aisleX < room.width / 2 ? "left" : "right";

  const rows = [...new Set(seats.map((seat) => seat.rowIndex))];
  const row = rows[0];
  const letters = rows.map((index) => room.rows[index]);
  const last = room.rows.length - 1;

  let directions: string;
  if (rows.length > 1) {
    directions = `Take the ${side ?? ""} aisle to rows ${list(letters)}.`.replace("  ", " ");
  } else if (row === last) {
    directions = `Row ${letters[0]} is the back row, just inside the door.`;
  } else {
    directions = `Take the ${side ?? ""} aisle to row ${letters[0]}${row === 0 ? ", the front row" : ""}.`.replace("  ", " ");
  }

  // Side by side in one block: say where they start, counted from the aisle.
  const block = seats[0].block;
  const sideBySide =
    rows.length === 1 &&
    seats.every((seat, index) => seat.block === block && (index === 0 || seat.number === seats[index - 1].number + 1));
  if (sideBySide) {
    const aisleOnLeft = aisleX < from;
    const fromAisle = aisleOnLeft ? seats : [...seats].reverse();
    const ids = fromAisle.map((seat) => seat.id);
    const before = room.seats.filter(
      (seat) => seat.rowIndex === row && seat.block === block && (aisleOnLeft ? seat.x < from : seat.x >= to),
    ).length;
    if (before === 0) {
      directions +=
        ids.length === 1 ? ` ${ids[0]} is on the aisle.` : ` ${ids[0]} is on the aisle, with ${list(ids.slice(1))} beside it.`;
    } else if (ids.length === 1) {
      directions += ` ${ids[0]} is the ${ordinal(before + 1)} seat in from the aisle.`;
    } else if (ids.length === 2) {
      directions += ` ${ids[0]} and ${ids[1]} are the ${ordinal(before + 1)} and ${ordinal(before + 2)} seats in from the aisle.`;
    } else {
      directions += ` ${list(ids)} start at the ${ordinal(before + 1)} seat in from the aisle.`;
    }
  }

  return {
    aisle,
    row,
    door: side ? `Way in on the ${side}` : "Way in at the back",
    directions,
  };
}
