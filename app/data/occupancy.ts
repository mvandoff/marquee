// Which seats of a room are sold, made up for the fixture. The same showing always fills the
// same way, so a page looks the same on every load and in every screenshot.

import type { Room, RoomSeat } from "./rooms";

/**
 * The seats the fixture never sells in a showing that isn't sold out, so they can be counted on to
 * be free there after a seed, except where one of the fixture's bookings owns them (MQ7F-3K92 does,
 * at its showing).
 */
export const ALWAYS_FREE = ["F7", "F8"];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A number from 0 to 1 that is always the same for the same seed. */
export function chance(seed: string): number {
  let t = (hash(seed) + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * The ids of the seats sold when `sold` of the room has gone. People book together and from
 * the middle out, two thirds of the way back first, so that is how the room fills.
 */
export function soldSeats(room: Room, seed: string, sold: number): Set<string> {
  if (sold >= 1) return new Set(room.seats.map((seat) => seat.id));

  const lastRow = room.rows.length - 1;
  const appeal = (seat: RoomSeat) => {
    const depth = 1 - Math.abs(seat.rowIndex / lastRow - 0.62) * 1.4;
    const centre = 1 - Math.abs(seat.across) ** 1.5;
    const partySize = 2 + (hash(`${seed}/${seat.row}/${seat.block}`) % 3);
    const shift = hash(`${seed}/${seat.row}`) % partySize;
    const party = chance(`${seed}/${seat.row}/${Math.floor((seat.number + shift) / partySize)}`);
    const own = chance(`${seed}/${seat.id}`);
    const accessible = seat.kind === "standard" ? 0 : -0.9;
    return depth * 0.45 + centre * 0.4 + party * 1.1 + own * 0.12 + accessible;
  };

  const ranked = room.seats
    .filter((seat) => !ALWAYS_FREE.includes(seat.id))
    .map((seat) => ({ id: seat.id, appeal: appeal(seat) }))
    .sort((a, b) => b.appeal - a.appeal);
  const count = Math.min(ranked.length, Math.round(sold * room.seats.length));
  return new Set(ranked.slice(0, count).map((seat) => seat.id));
}
