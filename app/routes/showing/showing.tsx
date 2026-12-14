import { useState } from "react";
import { data, redirect } from "react-router";

import type { Route } from "./+types/showing";
import { createHold } from "~/booking/checkout.server";
import { clockTime, weekdayName } from "~/booking/format";
import { getShowingMiss } from "~/booking/missing.server";
import { afterHold, readOwnHold } from "~/booking/own-hold";
import { dayPath } from "~/booking/paths";
import { overHttps } from "~/booking/preferences";
import { leftByKind, MAX_SEATS, type SeatPicker } from "~/booking/seats";
import { getSeatPicker } from "~/booking/seats.server";
import { BookingOrder } from "~/components/booking-order/booking-order";
import { SeatLegend, SeatMap, type LegendEntry, type SeatState } from "~/components/seat-map/seat-map";
import { SeatTaken } from "~/components/seat-taken/seat-taken";
import { BackLink } from "~/components/text-link/text-link";
import { useToday } from "~/components/use-today";
import { rooms, type Room } from "~/data/rooms";
import "./showing.css";

export async function loader({ params, request }: Route.LoaderArgs) {
  const address = new URL(request.url).searchParams;
  const picker = await getSeatPicker(
    params.id,
    { seats: address.get("seats"), justTaken: address.get("taken") },
    // Seats this browser already holds here are the customer's own: they open chosen, not taken.
    readOwnHold(request.headers.get("Cookie"), params.id),
  );
  if (!picker) throw data(await getShowingMiss(params.id), { status: 404 });
  return picker;
}

/**
 * "Continue to checkout": holds the seats the order posts and goes to checkout on the booking
 * that holds them, or back to the picker when it can't have them, to see which went. A hold this
 * browser already has here gives way to the new one, so asking again never refuses a customer
 * their own seats.
 */
export async function action({ params, request }: Route.ActionArgs) {
  const form = await request.formData();
  const seats = String(form.get("seats") ?? "").split(",").filter(Boolean);
  const result = await createHold(params.id, seats, readOwnHold(request.headers.get("Cookie"), params.id));
  if (result.state === "not-found") throw data(await getShowingMiss(params.id), { status: 404 });
  const { path, headers } = afterHold(result, { asked: seats, secure: overHttps(request) });
  return redirect(path, { headers });
}

// The page shows this browser's own hold, from its cookie: no shared cache may keep it.
export function headers(): HeadersInit {
  return { "Cache-Control": "private, no-store" };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: "Marquee Cinemas" }];
  const { film, time, status } = loaderData.showing;
  const what = status === "sold-out" ? "Sold out" : "Choose your seats";
  return [{ title: `${what}: ${film.title}, ${clockTime(time)}` }];
}

/**
 * How full the room is, as a lead and what follows it. When only a few are left and some of them
 * are wheelchair spaces or companion seats, it counts places and says what they are, so a party
 * without a wheelchair user knows what it can have, and "seats" only ever means seats.
 */
function availability(showing: SeatPicker["showing"], room: Room): [lead: string, rest?: string] {
  const { status, seatsLeft, seatCount } = showing;
  if (status === "open") return [`${seatsLeft} of ${seatCount} seats are free.`];

  const { seats, spaces, companions } = leftByKind(room, showing.taken);
  if (spaces === 0 && companions === 0) {
    return [`Only ${seatsLeft} ${seatsLeft === 1 ? "seat is" : "seats are"} left.`];
  }
  const seatWords = seats > 0 ? `${seats} ${seats === 1 ? "seat" : "seats"}` : "";
  const spaceWords = `${spaces} wheelchair ${spaces === 1 ? "space" : "spaces"}`;
  const companionWords = `${companions} companion ${companions === 1 ? "seat" : "seats"}`;
  // "2 seats and 2 wheelchair spaces, each with a companion seat."; "1 seat, 1 wheelchair space and 2 companion seats."
  const paired = spaces > 0 && spaces === companions;
  const accessible = paired
    ? `${spaceWords}, ${spaces === 1 ? "with" : "each with"} a companion seat`
    : [spaces > 0 && spaceWords, companions > 0 && companionWords].filter(Boolean).join(" and ");
  const rest = seatWords ? `${seatWords}${paired ? " and" : ","} ${accessible}` : accessible;
  return [`Only ${seatsLeft} ${seatsLeft === 1 ? "place is" : "places are"} left:`, ` ${rest}.`];
}

function AvailabilityLine({ words: [lead, rest] }: { words: [string, string?] }) {
  return (
    <>
      <strong>{lead}</strong>
      {rest}
    </>
  );
}

/**
 * Sold out: said plainly, then where to look: how many of the film's other showings still have
 * seats. The order column, beside it, carries the nearest of them as showtimes.
 */
function soldOutWords(showing: SeatPicker["showing"], elsewhere: SeatPicker["elsewhere"]): string {
  const booked = "Every seat for this showing has been booked.";
  if (!elsewhere) return `${booked} So has every other showing of ${showing.film.title} this week.`;
  const count = elsewhere.showings.length;
  const day = weekdayName(elsewhere.date);
  const showings = `${count} other ${count === 1 ? "showing" : "showings"}`;
  if (elsewhere.date === showing.date) {
    return `${booked} ${showings} on ${day} ${count === 1 ? "still has" : "still have"} seats.`;
  }
  return `${booked} Every other showing on ${weekdayName(showing.date)} is sold out too; ${count} on ${day} ${count === 1 ? "has" : "have"} seats.`;
}

function Picker({ showing, picked, justTaken, replacement, elsewhere }: SeatPicker) {
  const room = rooms[showing.room];
  const today = useToday();
  const [yours, setYours] = useState(picked);
  const [lost, setLost] = useState(justTaken);
  const [atLimit, setAtLimit] = useState(false);

  const taken = new Set(showing.taken);
  const stateOf = (id: string): SeatState =>
    yours.includes(id)
      ? "yours"
      : lost.includes(id)
        ? "just-taken"
        : taken.has(id)
          ? "taken"
          : "free";

  function toggle(id: string) {
    const adding = !yours.includes(id);
    setAtLimit(adding && yours.length >= MAX_SEATS);
    if (!adding) setYours(yours.filter((seat) => seat !== id));
    else if (yours.length < MAX_SEATS) setYours([...yours, id]);
  }

  function takeReplacement() {
    if (!replacement) return;
    setYours(replacement.replaces === "all" ? replacement.seats : [...yours, ...replacement.seats]);
    setLost([]);
  }

  // The order lists seats as they sit in the room, not as they were clicked.
  const seats = room.seats.filter((seat) => yours.includes(seat.id));
  const urgent = lost.length > 0;
  const soldOut = showing.status === "sold-out";
  const offered = urgent ? (replacement?.seats ?? []) : [];

  // The key names only what is in the room now.
  const states = room.seats.map((seat) => [seat, stateOf(seat.id)] as const);
  const legend: LegendEntry[] = soldOut
    ? []
    : [
        "free",
        // Lit seats are explained once there is one: the room shows what is in it now.
        ...(yours.length > 0 ? (["yours"] as const) : []),
        "taken",
        ...(states.some(([seat, state]) => seat.kind === "wheelchair" && state !== "taken")
          ? (["wheelchair"] as const)
          : []),
        ...(states.some(([seat, state]) => seat.kind === "companion" && state !== "taken")
          ? (["companion"] as const)
          : []),
        ...(lost.length > 0 ? (["just-taken"] as const) : []),
        ...(offered.length > 0 ? (["offered"] as const) : []),
      ];

  return (
    <main className="page showing">
      <div className="showing__room">
        <BackLink to={dayPath(showing.date, today)}>
          {showing.date === today ? "Today" : weekdayName(showing.date)}'s showings
        </BackLink>

        {/* One slot, the same height whichever fills it, so the room below never moves. */}
        <div className="showing__lead">
          <h1 className={urgent ? "visually-hidden" : "showing__title"}>
            {soldOut ? "This showing is sold out" : "Choose your seats"}
          </h1>
          {urgent ? (
            <SeatTaken
              yours={yours}
              lost={lost}
              replacement={replacement}
              onTake={takeReplacement}
              onDismiss={() => setLost([])}
            />
          ) : (
            <p
              className="showing__availability"
              data-status={atLimit ? "limit" : showing.status}
              role="status"
            >
              {atLimit ? (
                `${MAX_SEATS} seats is the most for one booking. Remove one to choose another.`
              ) : soldOut ? (
                soldOutWords(showing, elsewhere)
              ) : (
                <AvailabilityLine words={availability(showing, room)} />
              )}
            </p>
          )}
        </div>

        <SeatMap
          room={room}
          film={showing.film}
          screen={showing.screen}
          stateOf={stateOf}
          offered={offered}
          few={showing.status === "few"}
          onToggle={toggle}
        />
        <div className="showing__legend">
          <SeatLegend entries={legend} />
        </div>
      </div>

      <aside className="showing__side">
        <div className="showing__order">
          <BookingOrder
            form="choosing"
            showing={showing}
            seats={seats}
            lost={lost}
            waiting={urgent}
            elsewhere={elsewhere}
            onRemove={toggle}
          />
        </div>
      </aside>
    </main>
  );
}

export default function Showing({ loaderData }: Route.ComponentProps) {
  // A new showing, or the same one reopened on other seats, starts the picker afresh.
  const key = [loaderData.showing.id, ...loaderData.picked, "/", ...loaderData.justTaken].join(" ");
  return <Picker key={key} {...loaderData} />;
}
