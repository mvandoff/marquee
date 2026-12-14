// Choosing seats: which seats a booking may ask for, how to say where they are, and where to sit
// instead when a seat the customer chose has just gone to someone else.
//
// Plain functions over a room's plan, as much use in the browser as on the server. Nothing here
// imports React Router. The seat picker itself is read in seats.server.ts.

import type { Room, RoomSeat } from "~/data/rooms";
import type { OtherShowings, Showing } from "./showings";

/** The most seats one booking can hold. */
export const MAX_SEATS = 8;

export type Replacement = {
  seats: string[];
  /** "lost": take these in place of the seats that went. "all": move the whole party here. */
  replaces: "lost" | "all";
};

export type SeatPicker = {
  showing: Showing;
  /** The seats the customer has chosen and can still have. */
  picked: string[];
  /** Seats they had chosen that someone else has since booked. */
  justTaken: string[];
  replacement: Replacement | null;
  /** When the showing is sold out: the film's other showings with seats. */
  elsewhere: OtherShowings | null;
};

/** "F7,F8" from the address, kept to seats that exist in the room. */
export function parseSeats(room: Room, value: string | null): string[] {
  if (!value) return [];
  const known = new Set(room.seats.map((seat) => seat.id));
  return [...new Set(value.toUpperCase().split(","))].filter((id) => known.has(id));
}

/** Which of a showing's seats are free right now and which are taken. Each in the room's seat order. */
export type SeatAvailability = {
  showing: Showing;
  room: Room;
  available: string[];
  taken: string[];
};

/** What a booking's seat ids come to, checked against the room before anything is held. */
export type SeatChoice =
  | { ok: true; /** In the order they sit in the room. */ seats: string[] }
  /** No seat was asked for, or some of what was asked for is no seat of this room: `unknown` names those. */
  | { ok: false; why: "invalid"; unknown: string[] }
  /** More than one booking can hold. */
  | { ok: false; why: "too-many" };

/**
 * The seats a booking asks for, as a hold can take them: each one a seat of the room, none twice,
 * no more than `MAX_SEATS`. All or nothing: one id that is no seat refuses the choice rather than
 * shrinking it, so a booking never comes out smaller than what was asked for.
 */
export function chooseSeats(room: Room, ids: string[]): SeatChoice {
  const asked = [...new Set(ids.map((id) => id.trim().toUpperCase()))];
  const known = new Set(room.seats.map((seat) => seat.id));
  const unknown = asked.filter((id) => !known.has(id));
  if (asked.length === 0 || unknown.length > 0) return { ok: false, why: "invalid", unknown };
  if (asked.length > MAX_SEATS) return { ok: false, why: "too-many" };
  return { ok: true, seats: seatsIn(room, asked).map((seat) => seat.id) };
}

/** What is still free in a room, by kind: seats, wheelchair spaces and companion seats. */
export function leftByKind(room: Room, taken: Iterable<string>) {
  const gone = new Set(taken);
  const left = room.seats.filter((seat) => !gone.has(seat.id));
  const count = (kind: RoomSeat["kind"]) => left.filter((seat) => seat.kind === kind).length;
  return { seats: count("standard"), spaces: count("wheelchair"), companions: count("companion") };
}

/**
 * Where seats sit across the room, in words: a seat in a side block is "on the left" or "on the
 * right"; in the middle block it is "in the middle" within a seat and a half of the centre line,
 * and otherwise "left of center" or "right of center", so the words agree with the plan.
 */
export function acrossWords(room: Room, seats: RoomSeat[]): string {
  const blocks = room.blocks.length;
  const middle = (blocks - 1) / 2;
  const block = seats[0].block;
  if (block < middle) return "on the left";
  if (block > middle) return "on the right";
  const from = Math.min(...seats.map((seat) => seat.x));
  const to = Math.max(...seats.map((seat) => seat.x + 1));
  const offset = (from + to) / 2 - room.width / 2;
  if (Math.abs(offset) <= 1.5) return "in the middle";
  return offset < 0 ? "left of center" : "right of center";
}

/** How far back a row is, in words: the front third "near the screen", then "halfway back", "near the back". */
export function depthWords(room: Room, rowIndex: number): string {
  const share = (rowIndex + 0.5) / room.rows.length;
  return share < 1 / 3 ? "near the screen" : share < 2 / 3 ? "halfway back" : "near the back";
}

/** Seat ids as the seats they are, in the order they sit in the room. */
export function seatsIn(room: Room, ids: string[]): RoomSeat[] {
  return room.seats.filter((seat) => ids.includes(seat.id));
}

/**
 * Where to sit instead when some of a customer's seats have just gone to someone else: the
 * free seat beside the ones they still have, or failing that the nearest place the whole
 * party can sit together.
 */
export function suggestReplacement(
  room: Room,
  taken: Iterable<string>,
  kept: string[],
  lost: string[],
): Replacement | null {
  const gone = new Set(taken);
  const byId = new Map(room.seats.map((seat) => [seat.id, seat]));
  const isFree = (seat: RoomSeat | undefined): seat is RoomSeat =>
    !!seat && seat.kind === "standard" && !gone.has(seat.id);

  const keptSeats = kept.flatMap((id) => byId.get(id) ?? []);
  const lostSeats = lost.flatMap((id) => byId.get(id) ?? []);
  if (lostSeats.length === 0) return null;

  // One seat went and the rest sit together in a row: is there a free seat at either end?
  const row = keptSeats[0]?.row;
  if (lostSeats.length === 1 && row && keptSeats.every((seat) => seat.row === row)) {
    const numbers = keptSeats.map((seat) => seat.number);
    const block = keptSeats[0].block;
    const lostNumber = lostSeats[0].number;
    const ends = [Math.min(...numbers) - 1, Math.max(...numbers) + 1]
      .map((number) => byId.get(`${row}${number}`))
      .filter((seat) => isFree(seat) && seat.block === block && !kept.includes(seat.id))
      .sort((a, b) => Math.abs(a!.number - lostNumber) - Math.abs(b!.number - lostNumber));
    if (ends[0]) return { seats: [ends[0].id], replaces: "lost" };
  }

  // Otherwise the nearest run of free seats, in one block, that holds the whole party.
  const party = [...keptSeats, ...lostSeats];
  const size = party.length;
  const middleRow = party.reduce((sum, seat) => sum + seat.rowIndex, 0) / size;
  const middleX = party.reduce((sum, seat) => sum + seat.x, 0) / size;
  let best: { seats: RoomSeat[]; distance: number } | null = null;
  for (const start of room.seats) {
    const run = Array.from({ length: size }, (_, i) => byId.get(`${start.row}${start.number + i}`));
    if (!run.every((seat) => isFree(seat) && seat.block === start.block)) continue;
    const seats = run as RoomSeat[];
    if (seats.some((seat) => kept.includes(seat.id)) && size > 1) continue;
    const x = seats.reduce((sum, seat) => sum + seat.x, 0) / size;
    const distance = Math.abs(start.rowIndex - middleRow) * 1.3 + Math.abs(x - middleX);
    if (!best || distance < best.distance) best = { seats, distance };
  }
  return best ? { seats: best.seats.map((seat) => seat.id), replaces: "all" } : null;
}
