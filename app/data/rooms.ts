// The three auditorium plans Marquee builds. A plan is drawn front row first, as the customer
// sees it with the screen at the top: "s" a seat, "w" a wheelchair space, "c" its companion
// seat, "-" a gap where the wall cuts the row short, and a space for an aisle.
//
// Seats are numbered by column, so seat 7 is the same distance from the wall in every row.

export type RoomSize = "large" | "medium" | "small";

export type SeatKind = "standard" | "wheelchair" | "companion";

export type RoomSeat = {
  /** Row letter and seat number: "F7". */
  id: string;
  row: string;
  rowIndex: number;
  number: number;
  kind: SeatKind;
  /** Left edge, in seat widths from the room's left wall. */
  x: number;
  /** Where the seat sits across the room: -1 at the left wall, 0 on the centre line, 1 at the right. */
  across: number;
  /** Seats between two aisles share a block: 0 is the leftmost. */
  block: number;
};

export type Room = {
  size: RoomSize;
  /** Row letters, front row first. */
  rows: string[];
  seats: RoomSeat[];
  /** In seat widths, aisles included. */
  width: number;
  /** Centre line of each aisle, in seat widths from the left wall. */
  aisles: number[];
  /** Left and right edge of each block, in seat widths. */
  blocks: { from: number; to: number }[];
};

/** An aisle is a little narrower than a seat. */
const AISLE = 0.9;

const plans: Record<RoomSize, [row: string, plan: string][]> = {
  large: [
    ["A", "--ss ssssssssss ss--"],
    ["B", "-sss ssssssssss sss-"],
    ["C", "ssss ssssssssss ssss"],
    ["D", "ssss ssssssssss ssss"],
    ["E", "ssss ssssssssss ssss"],
    ["F", "ssss ssssssssss ssss"],
    ["G", "ssss ssssssssss ssss"],
    ["H", "ssss ssssssssss ssss"],
    ["J", "ssss ssssssssss ssss"],
    ["K", "ssss ssssssssss ssss"],
    ["L", "ssss ssssssssss ssss"],
    ["M", "ssss wcsssssscw ssss"],
  ],
  medium: [
    ["A", "-ss ssssssss ss-"],
    ["B", "sss ssssssss sss"],
    ["C", "sss ssssssss sss"],
    ["D", "sss ssssssss sss"],
    ["E", "sss ssssssss sss"],
    ["F", "sss ssssssss sss"],
    ["G", "sss ssssssss sss"],
    ["H", "sss ssssssss sss"],
    ["J", "sss ssssssss sss"],
    ["K", "sss wcsssscw sss"],
  ],
  small: [
    ["A", "-s ssssss s-"],
    ["B", "ss ssssss ss"],
    ["C", "ss ssssss ss"],
    ["D", "ss ssssss ss"],
    ["E", "ss ssssss ss"],
    ["F", "ss ssssss ss"],
    ["G", "ss ssssss ss"],
    ["H", "ss wcsscw ss"],
  ],
};

const kinds: Record<string, SeatKind> = { s: "standard", w: "wheelchair", c: "companion" };

function buildRoom(size: RoomSize): Room {
  const plan = plans[size];
  const reference = plan[plan.length - 1][1];
  const columns = reference.replaceAll(" ", "").length;
  const aisleCount = reference.split(" ").length - 1;
  const width = columns + aisleCount * AISLE;

  const aisles: number[] = [];
  const blocks: { from: number; to: number }[] = [];
  let edge = 0;
  for (const [index, block] of reference.split(" ").entries()) {
    blocks.push({ from: edge, to: edge + block.length });
    edge += block.length;
    if (index < aisleCount) {
      aisles.push(edge + AISLE / 2);
      edge += AISLE;
    }
  }

  const seats: RoomSeat[] = [];
  for (const [rowIndex, [row, cells]] of plan.entries()) {
    let number = 0;
    let block = 0;
    let x = 0;
    for (const cell of cells) {
      if (cell === " ") {
        block += 1;
        x += AISLE;
        continue;
      }
      number += 1;
      if (cell !== "-") {
        seats.push({
          id: `${row}${number}`,
          row,
          rowIndex,
          number,
          kind: kinds[cell],
          x,
          across: (x + 0.5 - width / 2) / (width / 2),
          block,
        });
      }
      x += 1;
    }
  }

  return { size, rows: plan.map(([row]) => row), seats, width, aisles, blocks };
}

export const rooms: Record<RoomSize, Room> = {
  large: buildRoom("large"),
  medium: buildRoom("medium"),
  small: buildRoom("small"),
};
