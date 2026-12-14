import { useState } from "react";

import { DOOR, ROW_BOW, roomDepth, seatDepth, seatTurn } from "~/components/room-shape";
import type { Film } from "~/data/films";
import type { Room, RoomSeat } from "~/data/rooms";
import "./seat-map.css";

export type SeatState = "free" | "taken" | "yours" | "just-taken";

const kindWords = { standard: "", wheelchair: ", wheelchair space", companion: ", companion seat" };
const stateWords: Record<SeatState, string> = {
  free: "free",
  taken: "taken",
  yours: "yours",
  "just-taken": "just taken by someone else",
};

// The room's measurements, in seat widths. The CSS lays everything out in the same unit.
/** Floor between the outermost seat and the side wall: room for the row's letter. */
const WALL = 1.25;
/** How tall the screen is drawn. */
const SCREEN = 3.2;
/** Clear floor between the screen and the front row. */
const FRONT = 0.75;
/** Clear floor between the back row and the back wall. */
const BACK = 0.4;
/** The share of the room's width the screen takes: the CSS draws it this wide. */
const SCREEN_SHARE = 0.72;
/**
 * The screen seen from above, in its own box: a band that curves towards the room, its ends
 * standing on the side walls. The band is the same depth all along (0.94 of the box), so the
 * picture on it is never pinched to a sliver in the middle.
 */
const SCREEN_SHAPE = "M0.015 0.06Q0.5 -0.06 0.985 0.06L1 1Q0.5 0.88 0 1Z";

function WheelchairIcon() {
  return (
    <svg className="seat-map__wheelchair" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="7.2" cy="2.6" r="1.4" />
      <path d="M7.2 5.2v4.2h3.6l1.9 3.8M7.2 7.2h3.2" />
      <path d="M5.3 7.6a3.9 3.9 0 1 0 4.9 4.7" />
    </svg>
  );
}

/**
 * What stands in a seat on the plan: its number, or the sign for a wheelchair space. Sized by
 * `--pitch`, so the ticket can draw the customer's seats as the plan does, larger. `numbered`
 * gives a wheelchair space its number too, the sign small in its corner as a companion seat's
 * mark is: on the ticket, where the number is what the door reads.
 */
export function SeatFace({
  seat,
  state,
  offered = false,
  numbered = false,
}: {
  seat: Pick<RoomSeat, "number" | "kind">;
  state: SeatState;
  offered?: boolean;
  numbered?: boolean;
}) {
  return (
    <span
      className="seat-map__cushion"
      data-state={state}
      data-kind={seat.kind}
      data-offered={offered || undefined}
      data-numbered={numbered || undefined}
    >
      {seat.kind === "wheelchair" && !numbered ? <WheelchairIcon /> : seat.number}
      {seat.kind === "wheelchair" && numbered && <WheelchairIcon />}
    </span>
  );
}

export type LegendEntry =
  | "free"
  | "yours"
  | "taken"
  | "wheelchair"
  | "companion"
  | "just-taken"
  | "offered";

const legendKeys: Record<
  LegendEntry,
  { label: string; state: SeatState; kind: RoomSeat["kind"]; number: number; offered?: boolean }
> = {
  free: { label: "Free", state: "free", kind: "standard", number: 7 },
  yours: { label: "Yours", state: "yours", kind: "standard", number: 7 },
  taken: { label: "Taken", state: "taken", kind: "standard", number: 7 },
  wheelchair: { label: "Wheelchair space", state: "free", kind: "wheelchair", number: 5 },
  companion: { label: "Companion seat", state: "free", kind: "companion", number: 6 },
  "just-taken": { label: "Just taken", state: "just-taken", kind: "standard", number: 8 },
  offered: { label: "Suggested", state: "free", kind: "standard", number: 6, offered: true },
};

const legendOrder: LegendEntry[] = [
  "free",
  "yours",
  "taken",
  "wheelchair",
  "companion",
  "just-taken",
  "offered",
];

/**
 * The key to the plan: only what is in the room now. Every state has its own shape or mark, so
 * none depends on its colour.
 */
export function SeatLegend({ entries }: { entries: LegendEntry[] }) {
  const shown = legendOrder.filter((entry) => entries.includes(entry));
  if (shown.length === 0) return null;
  return (
    <ul className="seat-map__legend" aria-label="Key to the seats">
      {shown.map((entry) => {
        const key = legendKeys[entry];
        return (
          <li key={entry}>
            <SeatFace seat={key} state={key.state} offered={key.offered} />
            {key.label}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Where the film's picture sits on the screen's band: as wide as it must be for its planCrop's
 * slice of the height to fill the band, moved so the slice's centre is the band's (but never so
 * far that the band runs past the picture's edge), and up so the slice's top is the band's top.
 */
function screenCrop(film: Film, room: Room): React.CSSProperties {
  const band = (SCREEN_SHARE * (room.width + 2 * WALL)) / SCREEN;
  const picture = film.backdropSize.width / film.backdropSize.height;
  const { top, height, centre = 0.5 } = film.planCrop;
  // The picture's width, in band widths: at least the band's, so it always covers it.
  const width = Math.max(1, picture / (height * band));
  const left = Math.min(0, Math.max(1 - width, 0.5 - centre * width));
  return {
    "--picture-width": width,
    "--picture-left": left,
    "--picture-top": top,
  } as React.CSSProperties;
}

/**
 * The walls, as the small plans draw them: cut in towards the screen, and open at the foot of each
 * aisle. The corners are cut only beside the rows that are cut short themselves, so the letter at
 * the end of every full-width row has its floor (`WALL`) between it and a straight wall, and the
 * cut passes outside the shorter rows' letters.
 */
function Walls({ room, depth }: { room: Room; depth: number }) {
  const width = room.width + 2 * WALL;
  const floor = SCREEN + FRONT;
  const back = floor + depth + BACK;
  const inset = 0.05;
  const screenLeft = (width * (1 - SCREEN_SHARE)) / 2;
  const corner = 0.45;
  // Where the side walls stop being cut in: level with the end seat of the first row that runs
  // the room's full width. Rooms differ: it is row C in the large room and row B in the others.
  const fullWidth = room.seats.find((seat) => seat.x === 0);
  const cut = floor + (fullWidth ? seatDepth(fullWidth) : 0);

  const sides =
    `M${screenLeft} ${SCREEN}L${inset} ${cut}V${back - corner}Q${inset} ${back} ${inset + corner} ${back}` +
    `M${width - screenLeft} ${SCREEN}L${width - inset} ${cut}V${back - corner}` +
    `Q${width - inset} ${back} ${width - inset - corner} ${back}`;
  const stops = [
    inset + corner,
    ...room.aisles.flatMap((x) => [x + WALL - DOOR, x + WALL + DOOR]),
    width - inset - corner,
  ];
  let backWall = "";
  for (let i = 0; i < stops.length; i += 2) backWall += `M${stops[i]} ${back}H${stops[i + 1]}`;

  return (
    <svg
      className="seat-map__walls"
      viewBox={`0 0 ${width} ${back + 0.1}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={sides + backWall} />
    </svg>
  );
}

/**
 * One showing's room, drawn from above with the screen at the top, the film on the screen. The
 * room is as wide as the space it is given, up to 33px a seat.
 */
export function SeatMap({
  room,
  film,
  screen,
  stateOf = () => "free",
  offered = [],
  few = false,
  onToggle,
}: {
  room: Room;
  /** The film on the screen. Without one the screen is dark. */
  film?: Film;
  /** What is written under the screen: its number ("Screen 2"), or words of its own. */
  screen: number | string;
  stateOf?: (id: string) => SeatState;
  /** Free seats being suggested to the customer: one dashed ring round them on the plan. */
  offered?: string[];
  /** Only a few seats are left, so the free ones are drawn a little heavier to be found at once. */
  few?: boolean;
  /** Without it the room is only a picture: no seat can be pressed or focused, and none is announced. */
  onToggle?: (id: string) => void;
}) {
  const live = onToggle !== undefined;
  const firstFree = room.seats.find((seat) => stateOf(seat.id) !== "taken")?.id;
  const [cursor, setCursor] = useState(
    () => room.seats.find((seat) => stateOf(seat.id) === "yours")?.id ?? firstFree,
  );
  const depth = roomDepth(room);
  // The suggested seats sit side by side in one row: one ring goes round them all.
  const suggested = room.seats.filter(
    (seat) => offered.includes(seat.id) && stateOf(seat.id) === "free",
  );

  // One stop in the tab order; the arrow keys walk the room from there.
  function walk(event: React.KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, [across: number, back: number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    const from = room.seats.find((seat) => seat.id === cursor);
    if (!step || !from) return;
    event.preventDefault();

    const [across, back] = step;
    const candidates = room.seats.filter((seat) =>
      back === 0
        ? seat.rowIndex === from.rowIndex && Math.sign(seat.x - from.x) === across
        : seat.rowIndex === from.rowIndex + back,
    );
    const next = candidates.sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
    if (!next) return;
    setCursor(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-seat="${next.id}"]`)?.focus();
  }

  /** A place on the floor, in seat widths: `x` from the first column, `y` from the front row. */
  const at = (x: number, y: number) => ({ "--x": x, "--y": y }) as React.CSSProperties;
  /** How far a row has bowed away from the screen at `x`. */
  const bowAt = (x: number) => ROW_BOW * (1 - ((x + 0.5 - room.width / 2) / (room.width / 2)) ** 2);

  return (
    <div className="seat-map" data-few={few || undefined} data-still={live ? undefined : true} aria-hidden={live ? undefined : true}>
      <div
        className="seat-map__room"
        style={
          {
            "--width": room.width + 2 * WALL,
            "--wall": WALL,
            "--screen": SCREEN,
            "--floor": SCREEN + FRONT,
            "--depth": depth + BACK,
          } as React.CSSProperties
        }
      >
        <svg className="seat-map__defs" width="0" height="0" aria-hidden="true">
          <defs>
            <clipPath id="seat-map-screen" clipPathUnits="objectBoundingBox">
              <path d={SCREEN_SHAPE} />
            </clipPath>
          </defs>
        </svg>
        <Walls room={room} depth={depth} />
        <div className="seat-map__screen" style={film && screenCrop(film, room)}>
          {film && <img src={film.backdrop} alt="" />}
          <svg
            className="seat-map__screen-edge"
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path className="seat-map__screen-edge-up" d={SCREEN_SHAPE} />
            <path className="seat-map__screen-edge-down" d={SCREEN_SHAPE} />
          </svg>
        </div>
        <p className="seat-map__screen-label">{typeof screen === "number" ? `Screen ${screen}` : screen}</p>

        <div
          className="seat-map__floor"
          role={live ? "group" : undefined}
          aria-label={live ? "Seats" : undefined}
          onKeyDown={live ? walk : undefined}
        >
          {/* A lamp at the foot of every row in each aisle, between the rows' letters. */}
          {room.aisles.flatMap((aisle) =>
            room.rows.map((row, rowIndex) => (
              <i
                key={`${aisle}-${row}`}
                className="seat-map__lamp"
                style={at(aisle - 0.5, rowIndex + 0.5 + bowAt(aisle - 0.5))}
              />
            )),
          )}

          {room.rows.map((row, rowIndex) => {
            const seats = room.seats.filter((seat) => seat.rowIndex === rowIndex);
            const flagged = seats.some((seat) => stateOf(seat.id) === "just-taken");
            const rowSuggested = !flagged && seats.some((seat) => offered.includes(seat.id));
            const first = seats[0];
            const last = seats[seats.length - 1];
            // A row's letter stands at each end of it, level with its end seats, and in each
            // aisle at the height the row has bowed to there, so it can be read straight across
            // from any block.
            const letters = [
              { x: first.x - 1, y: seatDepth(first) },
              ...room.aisles.map((aisle) => ({
                x: aisle - 0.5,
                y: rowIndex + bowAt(aisle - 0.5),
              })),
              { x: last.x + 1, y: seatDepth(last) },
            ];
            return (
              <div
                key={row}
                className="seat-map__row"
                role={live ? "group" : undefined}
                aria-label={live ? `Row ${row}` : undefined}
              >
                {letters.map(({ x, y }) => (
                  <span
                    key={x}
                    className="seat-map__row-letter"
                    data-flagged={flagged || undefined}
                    data-suggested={rowSuggested || undefined}
                    aria-hidden="true"
                    style={at(x, y)}
                  >
                    {row}
                  </span>
                ))}
                {seats.map((seat) => {
                  const state = stateOf(seat.id);
                  const gone = state === "taken" || state === "just-taken";
                  const place = { ...at(seat.x, seatDepth(seat)), rotate: `${seatTurn(seat)}deg` };
                  if (!live) {
                    return (
                      <span key={seat.id} className="seat-map__seat" style={place}>
                        <SeatFace seat={seat} state={state} />
                      </span>
                    );
                  }
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      className="seat-map__seat"
                      data-seat={seat.id}
                      aria-label={`${seat.id}${kindWords[seat.kind]}, ${stateWords[state]}`}
                      aria-pressed={gone ? undefined : state === "yours"}
                      aria-disabled={gone || undefined}
                      tabIndex={seat.id === cursor ? 0 : -1}
                      onFocus={() => setCursor(seat.id)}
                      onClick={() => !gone && onToggle(seat.id)}
                      style={place}
                    >
                      <SeatFace
                        seat={seat}
                        state={state}
                        offered={suggested.includes(seat)}
                      />
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {suggested.length > 0 && (
          <i
            className="seat-map__suggested"
            aria-hidden="true"
            style={
              {
                ...at(
                  Math.min(...suggested.map((seat) => seat.x)),
                  Math.min(...suggested.map(seatDepth)),
                ),
                "--across": Math.max(...suggested.map((seat) => seat.x)) - Math.min(...suggested.map((seat) => seat.x)) + 1,
                "--down":
                  Math.max(...suggested.map(seatDepth)) - Math.min(...suggested.map(seatDepth)) + 1,
                rotate: `${suggested.reduce((sum, seat) => sum + seatTurn(seat), 0) / suggested.length}deg`,
              } as React.CSSProperties
            }
          />
        )}

        {room.aisles.map((aisle) => (
          <p key={aisle} className="seat-map__door" style={at(aisle, 0)}>
            Way in
          </p>
        ))}
      </div>
    </div>
  );
}
