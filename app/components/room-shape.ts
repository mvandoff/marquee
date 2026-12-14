// How a room's plan is drawn: every row bows away from the screen, as the rows of a real
// auditorium do, so each seat faces the middle of the picture. Shared by the seat map and the
// small plans on the showtimes, so the two are always the same room.

import type { Room, RoomSeat } from "~/data/rooms";

/** How far the middle of a row sits behind its ends, in seat widths. */
export const ROW_BOW = 0.7;

/** Half the width of a door, in seat widths. */
export const DOOR = 0.7;

/** Degrees the seats at the walls turn in towards the screen. */
const TURN = 8;

/** Top edge of a seat, in seat widths from the front of the room. */
export function seatDepth(seat: Pick<RoomSeat, "rowIndex" | "across">): number {
  return seat.rowIndex + ROW_BOW * (1 - seat.across ** 2);
}

export function seatTurn(seat: Pick<RoomSeat, "across">): number {
  return -seat.across * TURN;
}

/** Front row to back wall, in seat widths. */
export function roomDepth(room: Room): number {
  return room.rows.length + ROW_BOW;
}
