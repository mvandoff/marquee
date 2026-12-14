import { data } from "react-router";

import type { Route } from "./+types/ticket";
import { clockTime, endTime, list, longDate, monthDay } from "~/booking/format";
import { getTicketMiss } from "~/booking/missing";
import { nowShowingPath } from "~/booking/paths";
import type { Ticket } from "~/booking/tickets";
import { getTicket } from "~/booking/tickets.server";
import { BarCode } from "~/components/bar-code/bar-code";
import { BookingOrder } from "~/components/booking-order/booking-order";
import { Button } from "~/components/button/button";
import { FilmFacts } from "~/components/film-facts/film-facts";
import { HousePlan, planDoorX, planHeight, planWidth } from "~/components/house-plan/house-plan";
import { LitScreen } from "~/components/lit-screen/lit-screen";
import { SeatFace } from "~/components/seat-map/seat-map";
import { TRAILERS } from "~/components/showing-facts/showing-facts";
import type { HeaderHandle } from "~/components/site-header/site-header";
import { BackLink } from "~/components/text-link/text-link";
import { useToday } from "~/components/use-today";
import { rooms, type Room } from "~/data/rooms";
import "./ticket.css";

export async function loader({ params }: Route.LoaderArgs) {
  const ticket = await getTicket(params.code);
  // A code no booking has is a miss like any other: the error page says so, with a 404.
  if (!ticket) throw data(getTicketMiss(params.code), { status: 404 });
  return { ticket };
}

// The ticket belongs to its showing's cinema: the header says it rather than offering a switch.
export const handle = {
  cinema: (data: Awaited<ReturnType<typeof loader>> | undefined) => data?.ticket.showing.cinema,
} satisfies HeaderHandle;

// The ticket carries the customer's name, email and card: no shared cache may keep it.
export function headers(): HeadersInit {
  return { "Cache-Control": "private, no-store" };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [];
  const { film, time, date } = loaderData.ticket.showing;
  return [{ title: `Your ticket: ${film.title}, ${clockTime(time)} ${longDate(date)}` }];
}

/**
 * Pixels a seat: each room as large as the column holds it, so a small room is drawn larger and
 * every room's screen comes out about one width. Smaller on paper.
 */
const PLAN_UNIT: Record<Room["size"], number> = { large: 18, medium: 21, small: 26 };
const PLAN_UNIT_NARROW: Record<Room["size"], number> = { large: 12, medium: 14, small: 19 };

/** The screen-and-room column's width in pixels (`--ticket-picture` in ticket.css): the large room at 18px a seat. */
const PICTURE = 388;
const PICTURE_NARROW = 260;

/** Where a plan's front wall runs, in pixels from its left edge, as `HousePlan` draws it: the film's screen hangs there. */
function frontWall(room: Room, unit: number): { from: number; to: number } {
  const px = (seats: number) => Math.round(seats * unit);
  const x0 = 1 + px(0.8);
  return { from: x0 + px(room.width * 0.1) - px(0.5), to: x0 + px(room.width * 0.9) + px(0.5) };
}

/**
 * How deep the screen and its room are drawn, in pixels, before any floor is added: the screen as
 * wide as the front wall at 2.39:1, the plan, and "Way in" under its door (ticket.css).
 */
function pictureDepth(room: Room, unit: number): number {
  const wall = frontWall(room, unit);
  return (wall.to - wall.from) / 2.39 + planHeight(room, unit) + unit * 0.6 + 4 + 9.5;
}

/**
 * The depth the facts and the stub take beside the picture in a window, in pixels, measured: the
 * head (235), the hairline's gap (24) and the door's facts with a line saying what the places are
 * and the way in (193).
 */
const FACTS_DEPTH = 452;

/**
 * The depth every room's picture is drawn to: the deepest room's, or the facts' if they are
 * deeper. A shallower room gets floor in front of its first row, so in every room the screen
 * hangs from the ticket's top line and the room stands on its foot, and every ticket is one depth.
 */
const pictureTo = (units: Record<Room["size"], number>, least = 0) =>
  Math.ceil(Math.max(least, ...Object.values(rooms).map((room) => pictureDepth(room, units[room.size]))));
const PICTURE_DEPTH = pictureTo(PLAN_UNIT, FACTS_DEPTH);
const PICTURE_DEPTH_NARROW = pictureTo(PLAN_UNIT_NARROW);

/**
 * How colourful a film's light must be to be thrown on the ticket's floor: a light nearer grey
 * than this (Elsinore's) comes out a dull smudge on the raised plate, so the floor is left bare.
 * Its chroma in OKLCH.
 */
const LIGHT_CHROMA = 0.09;

/** A colour's chroma in OKLCH, from its hex: how far it is from grey. */
function chroma(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

/** A clock time this wide or wider ("10:30 am") steps the time down a size, so it never meets "Where". */
const LONG_TIME = 8;

const kindWords = { standard: "", wheelchair: "wheelchair space", companion: "companion seat" };

export default function TicketPage({ loaderData }: Route.ComponentProps) {
  const { ticket } = loaderData;
  const today = useToday();
  const { showing, seats, way } = ticket;
  const { film, cinema } = showing;
  const room = rooms[showing.room];
  const ids = seats.map((seat) => seat.id);
  const rows = [...new Set(seats.map((seat) => seat.row))];
  // "Seats" only ever means seats: a booking with a wheelchair space counts places.
  const places = seats.some((seat) => seat.kind === "wheelchair");
  const what = places ? (seats.length === 1 ? "place" : "places") : seats.length === 1 ? "seat" : "seats";
  const kinds = seats.some((seat) => seat.kind !== "standard");

  return (
    <main className="page ticket">
      <div className="ticket__back">
        <BackLink to={nowShowingPath()}>Now showing</BackLink>
      </div>

      <div className="ticket__lead">
        <div>
          <h1 className="ticket__title">
            Your {what} {seats.length === 1 ? "is" : "are"} booked
          </h1>
          <p className="ticket__intro">
            {list(ids)} {seats.length === 1 ? "is" : "are"} yours. We've sent this ticket to {ticket.email}.
          </p>
        </div>
        <Button look="plain" size="small" className="ticket__print" onClick={() => window.print()}>
          Print ticket
        </Button>
      </div>

      <article
        className="ticket__ticket"
        aria-label={`Ticket ${ticket.code}`}
        style={{ "--film-light": film.screenLight } as React.CSSProperties}
      >
        <div className="ticket__main">
          {/* What it is, when and where: what a customer checks before leaving the house. */}
          <div className="ticket__head">
            <h2 className="ticket__film-title">{film.title}</h2>
            <FilmFacts film={film} genres={false} />
            <dl className="ticket__fields">
              <div className="ticket__when">
                <dt>When</dt>
                <dd>
                  <span
                    className="ticket__figure"
                    data-long={clockTime(showing.time).length >= LONG_TIME || undefined}
                  >
                    {clockTime(showing.time)}
                  </span>
                  <span className="ticket__day">{longDate(showing.date)}</span>
                  <span className="ticket__ends">
                    Ends about {endTime(showing.time, film.runtimeMinutes + TRAILERS)}
                  </span>
                </dd>
              </div>
              <div className="ticket__where">
                <dt>Where</dt>
                <dd>
                  <span className="ticket__cinema">{cinema.name}</span>
                  <span className="ticket__cinema">{cinema.town}</span>
                </dd>
              </div>
            </dl>
          </div>

          {/* Inside: which screen, row and seats, and the way to them. */}
          <div className="ticket__find">
            <div className="ticket__door">
            <dl className="ticket__fields">
              <div>
                <dt>Screen</dt>
                <dd className="ticket__figure">{showing.screen}</dd>
              </div>
              <div>
                <dt>{rows.length === 1 ? "Row" : "Rows"}</dt>
                <dd className="ticket__figure">{rows.join(" ")}</dd>
              </div>
              <div>
                <dt>{what[0].toUpperCase() + what.slice(1)}</dt>
                <dd className="ticket__seats">
                  <span className="ticket__faces">
                    {seats.map((seat) => (
                      <span key={seat.id} className="ticket__seat">
                        <span aria-hidden="true">
                          <SeatFace seat={seat} state="yours" numbered />
                        </span>
                        <span className="visually-hidden">{seat.id}</span>
                      </span>
                    ))}
                  </span>
                </dd>
              </div>
            </dl>
            {kinds && <p className="ticket__kinds">{kindsLine(seats)}</p>}
            </div>
            <div className="ticket__way">
              <h3 className="ticket__door-word">{way.door}</h3>
              <p className="ticket__directions">{way.directions}</p>
            </div>
          </div>

          {/* The film on its screen over the room it plays in, the way in dashed from the door. */}
          <div className="ticket__picture">
            {/* Drawn in whole pixels, so on paper the room is drawn smaller rather than scaled. */}
            <RoomPicture ticket={ticket} unit={PLAN_UNIT[room.size]} column={PICTURE} depth={PICTURE_DEPTH} />
            <RoomPicture
              ticket={ticket}
              unit={PLAN_UNIT_NARROW[room.size]}
              column={PICTURE_NARROW}
              depth={PICTURE_DEPTH_NARROW}
              narrow
            />
          </div>
        </div>

        {/* The stub: what the door scans, and what was paid. */}
        <div className="ticket__stub">
          <div className="ticket__code">
            <div className="ticket__scan">
              <BarCode code={ticket.code} />
              <p className="ticket__show">Show this code at the door.</p>
            </div>
            <div className="ticket__booked">
              <p>
                Booked by {ticket.name}
                {ticket.bookedAt.startsWith(today) ? " today" : ` on ${monthDay(ticket.bookedAt)}`} at{" "}
                {clockTime(ticket.bookedAt.slice(11, 16))}.
              </p>
              {/* Only what the product can honour: any box office can look a booking up. */}
              <p>Plans changed? Ask at the {cinema.name} box office.</p>
            </div>
          </div>
          <div className="ticket__paid">
            <BookingOrder
              form="confirmed"
              head={false}
              showing={showing}
              seats={seats}
              paid={ticket.paid}
              cardEnding={ticket.cardEnding}
            />
          </div>
        </div>
      </article>
    </main>
  );
}

/**
 * What the places that aren't plain seats are, said once under the door's facts on one line, by
 * their numbers as the faces show them: "3 is a wheelchair space and 4 a companion seat."
 */
function kindsLine(seats: Ticket["seats"]): string {
  const marked = seats.filter((seat) => seat.kind !== "standard");
  return `${list(marked.map((seat, index) => `${seat.number}${index === 0 ? " is" : ""} a ${kindWords[seat.kind]}`))}.`;
}

/**
 * The room the film plays in, as one picture: the film's own screen hung on the plan's front wall,
 * as wide as the wall, the room under it with the customer's seats lit and ringed and the way in
 * dashed up the aisle from its door, every seat drawn by itself. The plan's front wall and drawn
 * screen are left off: the film's screen is the room's, its foot the wall. Screen and room share
 * one centre line, on whole pixels, and the room gets floor before its first row to come out
 * `depth` deep.
 */
function RoomPicture({
  ticket,
  unit,
  column,
  depth,
  narrow = false,
}: {
  ticket: Ticket;
  unit: number;
  column: number;
  depth: number;
  narrow?: boolean;
}) {
  const { showing, seats, way } = ticket;
  const room = rooms[showing.room];
  const yours = new Set(seats.map((seat) => seat.id));
  const planX = Math.floor((column - planWidth(room, unit)) / 2);
  const wall = frontWall(room, unit);
  return (
    <figure
      className={narrow ? "ticket__room ticket__room--narrow" : "ticket__room"}
      style={{ "--unit": `${unit}px` } as React.CSSProperties}
      aria-hidden="true"
    >
      <div
        className="ticket__screen"
        style={{ marginInlineStart: `${planX + wall.from}px`, inlineSize: `${wall.to - wall.from}px` }}
      >
        <LitScreen film={showing.film} eager />
      </div>
      <div className="ticket__plan" style={{ marginInlineStart: `${planX}px` }}>
        <HousePlan
          room={room}
          unit={unit}
          picked
          seatBySeat
          openFront
          frontFloor={Math.round(depth - pictureDepth(room, unit))}
          light={chroma(showing.film.screenLight) >= LIGHT_CHROMA ? showing.film.screenLight : undefined}
          isYours={(id) => yours.has(id)}
          way={way}
        />
        <span className="ticket__screen-label">Screen {showing.screen}</span>
        <figcaption
          className="ticket__room-door"
          style={{ "--door-x": `${planDoorX(room, way.aisle, unit)}px` } as React.CSSProperties}
        >
          Way in
        </figcaption>
      </div>
    </figure>
  );
}
