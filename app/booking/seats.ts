// Choosing seats: one showing's room as the seat picker opens on it, and where to sit instead
// when a seat the customer chose has just gone to someone else.
//
// A stub over the fixtures. It imports nothing from React Router.

import { rooms, type Room, type RoomSeat } from "~/data/rooms";
import { getOtherShowings, getShowing, statusFor, type OtherShowings, type Showing } from "./showings";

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
 * A showing as the seat picker opens on it. `seats` is what the customer had chosen and
 * `justTaken` is what went to someone else in the meantime: in the stub both come from the
 * address, where the real service would know them from the hold it refused.
 */
export async function getSeatPicker(
  id: string,
  chosen: { seats: string | null; justTaken: string | null },
): Promise<SeatPicker | null> {
  const showing = await getShowing(id);
  if (!showing) return null;

  const room = rooms[showing.room];
  const justTaken = showing.status === "sold-out" ? [] : parseSeats(room, chosen.justTaken);
  const taken = [...new Set([...showing.taken, ...justTaken])];
  const picked = parseSeats(room, chosen.seats)
    .filter((seat) => !taken.includes(seat))
    .slice(0, MAX_SEATS);
  const seatsLeft = showing.seatCount - taken.length;
  const status = statusFor(seatsLeft, showing.seatCount);

  return {
    showing: { ...showing, taken, seatsLeft, status },
    picked,
    justTaken,
    replacement: suggestReplacement(room, taken, picked, justTaken),
    elsewhere: status === "sold-out" ? await getOtherShowings(showing) : null,
  };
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
