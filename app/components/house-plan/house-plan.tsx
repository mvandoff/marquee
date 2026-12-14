import { useId } from "react";

import { DOOR, ROW_BOW, roomDepth, seatDepth } from "~/components/room-shape";
import type { Room } from "~/data/rooms";
import "./house-plan.css";

/** Floor kept clear between the seats and the side and back walls, in seat widths. */
const MARGIN = 0.8;
/** The wall the screen hangs on, in seat widths in front of the front row. */
const FRONT = 2.1;
/** How far down the side walls the front corners are cut off, as the front rows are. */
const CUT = 2.6;
/** Room left round the walls for their stroke, in pixels. */
const PAD = 1;

/** How tall a room's plan is drawn, in pixels, so a row of plans can keep room for the largest. */
export function planHeight(room: Room, unit = 4): number {
  return 2 * PAD + 1 + Math.round((FRONT + roomDepth(room) + MARGIN) * unit);
}

/** How wide a room's plan is drawn, in pixels, so a plan can be placed on whole pixels. */
export function planWidth(room: Room, unit = 4): number {
  return 2 * PAD + 1 + Math.round((room.width + 2 * MARGIN) * unit);
}

/** Where the door at the foot of an aisle is centred, in pixels from the plan's left edge. */
export function planDoorX(room: Room, aisle: number, unit = 4): number {
  return PAD + Math.round(MARGIN * unit) + Math.round(room.aisles[aisle] * unit);
}

/**
 * The whole room at a glance, drawn as a plan: its walls, the screen on the front one, a door
 * at the foot of each aisle, and every seat. The large map's grammar at a few pixels a seat: a
 * taken seat is filled, and taken seats fuse into one solid mass, the heaviest thing in the room,
 * so a room fills up as it sells; a free seat is the faintest mark, a point on the bare floor, so
 * an empty room reads as open floor and the seats left in a full one show as gaps in the block.
 *
 * Drawn in whole pixels, not scaled: every seat starts on a pixel and every wall runs down the
 * middle of one, so at a few pixels a seat the marks stay crisp instead of blurring together.
 */
export function HousePlan({
  room,
  isSold,
  isYours,
  unit = 4,
  released = false,
  way,
  light,
  picked = false,
  seatBySeat = false,
  openFront = false,
  frontFloor = 0,
  className,
}: {
  room: Room;
  /** Which seats are taken: not needed seat by seat, where every seat but the customer's is drawn alike. */
  isSold?: (id: string, index: number) => boolean;
  isYours?: (id: string) => boolean;
  /** Pixels a seat. */
  unit?: number;
  /** The customer's seats are theirs no longer (a hold that ended): still ringed, but unlit. */
  released?: boolean;
  /** Let everyone else's seats recede, so the customer's stand out: for a plan that is about theirs. */
  picked?: boolean;
  /** The film's light (its `screenLight`): with the lights down the screen throws a little of it on the front rows. */
  light?: string;
  /**
   * Every seat drawn by itself, on the pixel grid a constant gap from its neighbours, for a plan
   * large enough that a seat can be one (the ticket): everyone else's seats, taken or free, one
   * quiet square each, the customer's lit one by one, level, inside a ring drawn in the gap round
   * them. Nothing fuses into a mass, and no seat is ever left off, so the seats can be counted.
   */
  seatBySeat?: boolean;
  /**
   * Leave the front wall and the drawn screen off, for a plan with a real screen hung on its front
   * (the ticket's film): the screen's own foot is the wall. The film's light then starts a little
   * way into the room, leaving the screen's label on bare floor.
   */
  openFront?: boolean;
  /** Pixels of floor added between the front wall and the front row, so a plan can be drawn to a set depth. */
  frontFloor?: number;
  /**
   * The way in to the customer's seats: a dashed line from just outside the door at the foot of
   * `aisle`, through it and up the aisle to `row`. It runs a little below the plan's box.
   */
  way?: { aisle: number; row: number };
  className?: string;
}) {
  const px = (seats: number) => Math.round(seats * unit);
  const lightId = `house-plan-${useId().replace(/[^\w-]/g, "")}`;

  // Walls on half pixels, so a 1px line is one pixel wide.
  const left = PAD + 0.5;
  const right = left + px(room.width + 2 * MARGIN);
  const front = PAD + 0.5;
  const back = front + px(FRONT + roomDepth(room) + MARGIN) + frontFloor;
  // Where seat (0, 0) starts: on a whole pixel.
  const x0 = left - 0.5 + px(MARGIN);
  const y0 = front - 0.5 + px(FRONT) + frontFloor;

  // Taken seats are the mass: each fills its place and runs on into a taken neighbour in the
  // same row and block, so a row of people is one solid bar, with a pixel between rows. A free
  // seat is a faint point in the middle of its place.
  // Seat by seat, each seat is a square with a constant gap round it, so rows and aisles read.
  const apart = seatBySeat ? Math.max(3, Math.round(unit * 0.2)) : 1;
  const cell = Math.max(2, Math.round(unit) - apart);
  const point = Math.max(1, Math.round(unit / 2));
  const inset = Math.round((cell - point) / 2);
  const state: ("yours" | "sold" | "free" | "clear")[] = room.seats.map((seat, index) =>
    isYours?.(seat.id) ? "yours" : isSold?.(seat.id, index) ? "sold" : "free",
  );
  const at = new Map(room.seats.map((seat, index) => [`${seat.rowIndex}:${seat.number}`, index]));
  const place = (index: number) => {
    const seat = room.seats[index];
    return { x: x0 + px(seat.x), y: y0 + px(seatDepth(seat)) };
  };

  // The customer's seats are lit, each run of them side by side as one bar, and one ring goes
  // round each run a gap of floor away, so they stand out in either theme. A row bows, so a run's
  // seats can sit a pixel or two apart in depth: its bar and ring span the lowest and highest.
  const gap = Math.max(2, Math.round(unit * 0.35));
  const ringWidth = Math.max(1, Math.round(unit / 7));
  const rings: { x: number; to: number; top: number; bottom: number }[] = [];
  const runs: number[][] = [];
  let last = -1;
  for (const [index, seat] of room.seats.entries()) {
    if (state[index] !== "yours") continue;
    const { x, y } = place(index);
    const before = room.seats[last];
    const ring = rings.at(-1);
    if (
      ring &&
      before &&
      before.rowIndex === seat.rowIndex &&
      before.block === seat.block &&
      before.number === seat.number - 1
    ) {
      Object.assign(ring, {
        to: x + cell,
        top: Math.min(ring.top, y),
        bottom: Math.max(ring.bottom, y + cell),
      });
      runs.at(-1)!.push(index);
    } else {
      rings.push({ x, to: x + cell, top: y, bottom: y + cell });
      runs.push([index]);
    }
    last = index;
  }

  const marks = { free: "", sold: "", yours: "", ring: "", seat: "" };
  // The ring's outer edge, for the way in to stop short of.
  const outer: { x: number; to: number; top: number; bottom: number }[] = [];
  let ringStroke = ringWidth;
  if (seatBySeat) {
    // Seat by seat, no seat is ever left off: each run is lit level, centred between the rows in
    // front and behind, and its ring is drawn in the gap round it, clear of the lit seats and of
    // every neighbour by a pixel, so the room stays whole and its seats can be counted.
    const squares = room.seats.map((_, index) => place(index));
    const levels = runs.map((run, n) => {
      const { x, to } = rings[n];
      const ys = run.map((index) => squares[index].y);
      const [high, low] = [Math.min(...ys), Math.max(...ys)];
      let ahead = high - apart;
      let behind = low + cell + apart;
      let beside = x - apart;
      let after = to + apart;
      for (const [index, square] of squares.entries()) {
        if (state[index] === "yours") continue;
        const overX = square.x < to && square.x + cell > x;
        if (overX && square.y < high) ahead = Math.max(ahead, square.y + cell);
        if (overX && square.y > low) behind = Math.min(behind, square.y);
        const overY = square.y < low + cell && square.y + cell > high;
        if (overY && square.x < x) beside = Math.max(beside, square.x + cell);
        if (overY && square.x > x) after = Math.min(after, square.x);
      }
      // Level, halfway between the neighbours in front and behind.
      const top = Math.round((ahead + behind - cell) / 2);
      const floor = Math.min(top - ahead, behind - top - cell, x - beside, after - to);
      // A pixel of floor each side of the ring; where even that won't fit, the lit seats draw in.
      const draw = Math.max(0, 3 - floor);
      return { x, to, top, floor, draw };
    });
    // One line for every ring, two pixels at most, or as wide as the tightest gap allows.
    ringStroke = Math.min(2, ...levels.map(({ floor, draw }) => Math.max(1, floor + draw - 2)));
    for (const [n, { x, to, top, draw }] of levels.entries()) {
      const lit = cell - 2 * draw;
      if (!released) {
        for (const index of runs[n]) marks.yours += `M${squares[index].x + draw} ${top + draw}h${lit}v${lit}h${-lit}Z`;
      }
      const reach = 1 - draw + ringStroke / 2;
      const [left, right, ringTop, ringBottom] = [x - reach, to + reach, top - reach, top + cell + reach];
      marks.ring += `M${left} ${ringTop}H${right}V${ringBottom}H${left}Z`;
      const half = ringStroke / 2;
      outer.push({ x: left - half, to: right + half, top: ringTop - half, bottom: ringBottom + half });
    }
    // Everyone else's seats one quiet tone, taken or free: on a plan about the customer's seats,
    // who sits where is no use to them, and a second tone would compete with the lit ones.
    for (const [index, square] of squares.entries()) {
      if (state[index] === "yours" && !released) continue;
      marks.seat += `M${square.x} ${square.y}h${cell}v${cell}h${-cell}Z`;
    }
  } else {
    // A seat the ring would cross is left off, so the ring stands on bare floor, never half over a mark.
    const reach = gap + ringWidth;
    for (const [index] of room.seats.entries()) {
      if (state[index] === "yours") continue;
      const { x, y } = place(index);
      const crossed = rings.some(
        (ring) =>
          x < ring.to + reach &&
          x + cell > ring.x - reach &&
          y < ring.bottom + reach &&
          y + cell > ring.top - reach,
      );
      if (crossed) state[index] = "clear";
    }
    for (const ring of rings) {
      // The stroke's inner edge a whole gap out, on whole pixels whatever its width.
      const out = gap + ringWidth / 2;
      const [left, right] = [ring.x - out, ring.to + out];
      const [top, bottom] = [ring.top - out, ring.bottom + out];
      marks.ring += `M${left} ${top}H${right}V${bottom}H${left}Z`;
      outer.push({ x: ring.x - out - ringWidth / 2, to: ring.to + out + ringWidth / 2, top: 0, bottom: bottom + ringWidth / 2 });
      // The run lit as one level bar: a row's bow would otherwise step it a pixel inside its ring.
      // Released, there is no bar: the seats are free points like any other, inside the ring.
      if (!released) marks.yours += `M${ring.x} ${ring.top}H${ring.to}V${ring.bottom}H${ring.x}Z`;
    }
    for (const [index, seat] of room.seats.entries()) {
      const { x, y } = place(index);
      const next = at.get(`${seat.rowIndex}:${seat.number + 1}`);
      const fusesWith = (kind: string) =>
        next !== undefined && state[next] === kind && room.seats[next].block === seat.block;
      const width = (kind: string) => (fusesWith(kind) ? px(room.seats[next!].x) - px(seat.x) : cell);
      if (state[index] === "sold") marks.sold += `M${x} ${y}h${width("sold")}v${cell}h${-width("sold")}Z`;
      else if (state[index] === "free" || (released && state[index] === "yours"))
        marks.free += `M${x + inset} ${y + inset}h${point}v${point}h${-point}Z`;
    }
  }

  const screen = { from: x0 + px(room.width * 0.1), to: x0 + px(room.width * 0.9) };
  const cut = y0 + px(CUT);
  const corner = px(0.5);

  // Clockwise from the back wall's left corner: side wall, cut corner, front wall, and round again.
  const shell =
    `M${left + corner} ${back}Q${left} ${back} ${left} ${back - corner}V${cut}` +
    `L${screen.from - px(0.5)} ${front}H${screen.to + px(0.5)}L${right} ${cut}` +
    `V${back - corner}Q${right} ${back} ${right - corner} ${back}`;
  // With a real screen hung on the front, the walls stop at its corners: its foot is the front wall.
  const walls = openFront
    ? `M${left + corner} ${back}Q${left} ${back} ${left} ${back - corner}V${cut}L${screen.from - px(0.5)} ${front}` +
      `M${screen.to + px(0.5)} ${front}L${right} ${cut}V${back - corner}Q${right} ${back} ${right - corner} ${back}`
    : shell;
  // The back wall, left open where an aisle meets it.
  const stops = [
    left + corner,
    ...room.aisles.flatMap((x) => [x0 + px(x - DOOR) + 0.5, x0 + px(x + DOOR) - 0.5]),
    right - corner,
  ];
  let backWall = "";
  for (let i = 0; i < stops.length; i += 2) backWall += `M${stops[i]} ${back}H${stops[i + 1]}`;

  // The way in: from the door, up the middle of the aisle, to the row, level with its seats there.
  let wayPath = "";
  let wayDashes = "";
  if (way) {
    const x = planDoorX(room, way.aisle, unit);
    const across = (room.aisles[way.aisle] - room.width / 2) / (room.width / 2);
    let row = Math.round(y0 + px(way.row + ROW_BOW * (1 - across ** 2)) + cell / 2);
    // Never through a ring or up beside one: a line that would run into one, or past it within a
    // seat, stops a clear gap short of its foot.
    const clear = seatBySeat ? apart + 1 : gap;
    const met = outer.find((ring) => x > ring.x - unit && x < ring.to + unit && ring.bottom + clear > row);
    if (met) row = Math.ceil(met.bottom + clear);
    // In through the door: from just outside the back wall, so even the back row's way is seen to start there.
    const start = back + Math.round(unit * 0.6);
    // Drawn from the seats down to the door in whole dashes, the gaps between them evened out, so
    // the line ends on a whole dash at both ends, never on a stray pixel or two.
    const [dash, space] = [Math.round(unit / 3), Math.round(unit / 4)];
    const length = Math.round(start - row);
    const count = Math.max(1, Math.round((length + space) / (dash + space)));
    const spaces = count - 1;
    const spare = length - count * dash;
    const pattern: number[] = [];
    for (let i = 0; i < count; i += 1) {
      pattern.push(i === count - 1 ? dash + (spaces ? 0 : spare) : dash);
      if (i < spaces) {
        // The spare pixels shared out between the gaps, a pixel more in some.
        pattern.push(Math.floor((spare * (i + 1)) / spaces) - Math.floor((spare * i) / spaces));
      }
    }
    wayPath = `M${x} ${row}V${row + length}`;
    wayDashes = `${pattern.join(" ")} ${length}`;
  }

  const width = right + 0.5 + PAD;
  const height = back + 0.5 + PAD;
  const middle = (screen.from + screen.to) / 2;
  // Where the film's light starts: at the screen, or with a real screen hung on the front, a seat
  // and a quarter in, faded in over a seat, so the screen's label stands on bare floor.
  const lightTop = openFront ? front + px(1.25) : front;

  return (
    <svg
      className={[
        "house-plan",
        released && "house-plan--released",
        picked && "house-plan--picked",
        seatBySeat && "house-plan--seat-by-seat",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <path className="house-plan__floor" d={`${shell}Z`} />
      {light && (
        <>
          <defs>
            {/* A wash that eases out to nothing well inside its own edge, so no edge shows. */}
            <radialGradient
              id={`${lightId}-pool`}
              gradientUnits="userSpaceOnUse"
              cx={middle}
              cy={lightTop}
              r={(screen.to - screen.from) / 2 + unit * 2}
              gradientTransform={`translate(0 ${lightTop}) scale(1 0.55) translate(0 ${-lightTop})`}
            >
              <stop offset="0" stopColor={light} stopOpacity="0.55" />
              <stop offset="0.25" stopColor={light} stopOpacity="0.36" />
              <stop offset="0.5" stopColor={light} stopOpacity="0.16" />
              <stop offset="0.75" stopColor={light} stopOpacity="0.04" />
              <stop offset="1" stopColor={light} stopOpacity="0" />
            </radialGradient>
            <clipPath id={`${lightId}-room`}>
              <path d={`${shell}Z`} />
            </clipPath>
            {openFront && (
              <>
                <linearGradient
                  id={`${lightId}-in`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1={lightTop}
                  x2="0"
                  y2={lightTop + px(1)}
                >
                  <stop offset="0" stopColor="#fff" stopOpacity="0" />
                  <stop offset="1" stopColor="#fff" stopOpacity="1" />
                </linearGradient>
                <mask id={`${lightId}-fade`} maskUnits="userSpaceOnUse">
                  <rect x={left} y={lightTop} width={right - left} height={back - lightTop} fill={`url(#${lightId}-in)`} />
                </mask>
              </>
            )}
          </defs>
          <rect
            className="house-plan__light"
            x={left}
            y={lightTop}
            width={right - left}
            height={back - lightTop}
            fill={`url(#${lightId}-pool)`}
            clipPath={`url(#${lightId}-room)`}
            mask={openFront ? `url(#${lightId}-fade)` : undefined}
          />
        </>
      )}
      <path className="house-plan__walls" d={walls + backWall} />
      {!openFront && (
        <path
          className="house-plan__screen"
          d={`M${screen.from} ${front + unit * 1.55}Q${middle} ${front + unit * 0.15} ${screen.to} ${front + unit * 1.55}`}
          strokeWidth={Math.max(1.25, unit * 0.36)}
        />
      )}
      {seatBySeat ? (
        <path className="house-plan__seat" d={marks.seat} />
      ) : (
        <>
          <path className="house-plan__sold" d={marks.sold} />
          <path className="house-plan__free" d={marks.free} />
        </>
      )}
      {/* The ring clears the floor inside it, so the lit seats never touch a neighbour's mark. */}
      <path className="house-plan__yours-ring" d={marks.ring} strokeWidth={ringStroke} />
      <path className="house-plan__yours" d={marks.yours} />
      {wayPath && (
        <path
          className="house-plan__way"
          d={wayPath}
          strokeWidth={Math.max(1, Math.round(unit / 7))}
          strokeDasharray={wayDashes}
        />
      )}
    </svg>
  );
}
