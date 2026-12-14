import { Form } from "react-router";

import { HOLD_ENDING_SECONDS, HOLD_SECONDS } from "~/booking/checkout";
import { clockTime, countdown, money, weekdayName } from "~/booking/format";
import { dayPath, filmPath, showingPath } from "~/booking/paths";
import { acrossWords, leftByKind, MAX_SEATS } from "~/booking/seats";
import type { OtherShowings, Showing } from "~/booking/showings";
import { Button, ButtonLink } from "~/components/button/button";
import { useSending } from "~/components/button/use-sending";
import { ShowingFacts } from "~/components/showing-facts/showing-facts";
import { roomFloor, Showtimes } from "~/components/showtimes/showtimes";
import { useToday } from "~/components/use-today";
import { rooms, type Room, type RoomSeat } from "~/data/rooms";
import "./booking-order.css";

const kindWords = {
  standard: "",
  wheelchair: "Wheelchair space",
  companion: "Companion seat",
};

/**
 * Where a seat is, in words that add to its badge: which block it is in and whether it is on an
 * aisle. A wheelchair space or companion seat says what it is instead, and a seat beside one
 * already listed says so, so neighbours aren't described twice.
 */
function placeOf(seat: RoomSeat, room: Room, chosen: RoomSeat[]): string {
  if (seat.kind !== "standard") return kindWords[seat.kind];
  const before = chosen.find(
    (other) => other.row === seat.row && other.block === seat.block && other.number === seat.number - 1,
  );
  if (before) return `Beside ${before.id}`;
  const blocks = room.blocks.length;
  const middle = (blocks - 1) / 2;
  const side = seat.block === middle ? "Middle" : seat.block < middle ? "Left" : "Right";
  const { from, to } = room.blocks[seat.block];
  const onAisle = (seat.x === from && seat.block > 0) || (seat.x + 1 === to && seat.block < blocks - 1);
  if (onAisle) return `${side}, on the aisle`;
  const across = acrossWords(room, [seat]);
  return across[0].toUpperCase() + across.slice(1);
}

type Order = {
  showing: Showing;
  /** Head the order with the showing it is for. Only the ticket, which names it larger itself, leaves it off. */
  head?: boolean;
  /** The customer's seats, in the order they sit. */
  seats: RoomSeat[];
};

type Choosing = Order & {
  form: "choosing";
  /** Seats that have just gone to someone else, still listed so the order explains its total. */
  lost: string[];
  /** A notice on the page wants an answer first, so the way on steps back from being the lit button. */
  waiting: boolean;
  /** When the showing is sold out: where else the film has seats. */
  elsewhere: OtherShowings | null;
  onRemove: (id: string) => void;
};

type Checkout = Order & {
  form: "checkout";
  /** The seconds left on the hold now (the page counts them, see `useHold`), 0 when it has ended. */
  secondsLeft: number;
};

type Confirmed = Order & {
  form: "confirmed";
  /** In cents. */
  paid: number;
  cardEnding: string;
};

/**
 * The order: which showing, which seats, what they cost. It stands in the same place on the
 * seat picker ("choosing"), at checkout and on the ticket ("confirmed"), and only its last
 * part changes: the way on, the time left on the hold, or what was paid.
 */
export function BookingOrder(props: Choosing | Checkout | Confirmed) {
  const { showing, seats, form, head = true } = props;
  const lost = form === "choosing" ? props.lost : [];
  const total = seats.length * showing.price;
  const soldOut = form === "choosing" && showing.status === "sold-out";
  // At checkout, once the hold has ended the seats are back on sale: listed still, no longer lit.
  const released = form === "checkout" && props.secondsLeft <= 0;
  const room = rooms[showing.room];
  const most = Math.min(MAX_SEATS, showing.seatsLeft);
  // When some of what is left is for wheelchair users, the room counts places, and so does this.
  const left = leftByKind(room, showing.taken);
  const kept = showing.status === "few" ? left.spaces + left.companions : 0;
  // On the ticket and while choosing, "seats" only ever means seats: a booking with a wheelchair
  // space counts places.
  const places = form !== "checkout" && seats.some((seat) => seat.kind === "wheelchair");
  const things = places ? "places" : "seats";
  // While choosing, the way on posts the seats to the showing, which holds them: see its action.
  const hold = showingPath(showing.id);
  const { sending, send } = useSending(hold);

  return (
    <section className="booking-order" aria-label="Your order">
      {head && <ShowingFacts showing={showing} />}

      <div className="booking-order__part" hidden={soldOut}>
        {/* On the ticket the facts beside the stub say where the seats are: the receipt only lists them. */}
        <h2 className="booking-order__heading">{released ? "Seats you chose" : `Your ${things}`}</h2>
        {seats.length === 0 && lost.length === 0 ? (
          <p className="booking-order__note">
            None yet. <EmptyWords most={most} seats={left.seats} kept={kept} /> Every {kept > 0 ? "place" : "seat"}{" "}
            at this showing is {money(showing.price)}.
          </p>
        ) : (
          <ul
            className="booking-order__seats"
            data-many={seats.length > 5 || undefined}
            data-released={released || undefined}
          >
            {seats.map((seat) => (
              <li key={seat.id} className="booking-order__seat">
                <span className="booking-order__seat-id">{seat.id}</span>
                <span className="booking-order__seat-where">
                  {form === "confirmed" ? kindWords[seat.kind] || "Seat" : placeOf(seat, room, seats)}
                </span>
                {form === "choosing" && (
                  <button
                    className="booking-order__remove"
                    type="button"
                    onClick={() => props.onRemove(seat.id)}
                    aria-label={`Remove ${seat.id}`}
                  >
                    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
                      <path d="M2 2l8 8M10 2l-8 8" />
                    </svg>
                  </button>
                )}
                <span className="booking-order__price">{money(showing.price)}</span>
              </li>
            ))}
            {lost.map((id) => (
              <li key={id} className="booking-order__seat booking-order__seat--lost">
                <span className="booking-order__seat-id">{id}</span>
                <span className="booking-order__seat-where">Taken by someone else</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {soldOut ? (
        <Elsewhere showing={showing} elsewhere={props.elsewhere} />
      ) : (
        <div className="booking-order__part">
          {/* Nothing is owed once a hold has ended, so there is no total to show. */}
          <p className="booking-order__total" hidden={seats.length === 0 || released}>
            <span>
              {form === "confirmed" ? "Paid" : "Total"}
              {seats.length > 0 && (
                <span className="booking-order__count">
                  {seats.length} {seats.length === 1 ? things.slice(0, -1) : things}
                </span>
              )}
            </span>
            <strong>{money(form === "confirmed" ? props.paid : total)}</strong>
          </p>

          {form === "choosing" && (
            <>
              {seats.length > 0 ? (
                <Form method="post" action={hold} className="booking-order__continue" onSubmit={send()}>
                  <input type="hidden" name="seats" value={seats.map((seat) => seat.id).join(",")} />
                  <Button
                    type="submit"
                    wide
                    look={props.waiting ? "plain" : "lit"}
                    disabled={Boolean(sending)}
                    aria-busy={Boolean(sending) || undefined}
                  >
                    {sending
                      ? `Holding your ${seats.length === 1 ? things.slice(0, -1) : things}`
                      : "Continue to checkout"}
                  </Button>
                </Form>
              ) : (
                <Button wide aria-disabled="true">
                  Continue to checkout
                </Button>
              )}
              <p className="booking-order__note booking-order__note--small">
                Seats are held for {HOLD_SECONDS / 60} minutes from the moment you continue, so you have time
                to pay.
              </p>
            </>
          )}

          {form === "checkout" && <HoldClock left={props.secondsLeft} seats={seats.map((seat) => seat.id)} />}

          {form === "confirmed" && (
            <p className="booking-order__note booking-order__note--small">Card ending {props.cardEnding}.</p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * In place of the seats and the way on, when the showing is sold out: how many of the film's
 * other showings still have seats, the nearest in time to this one, and the way to them all.
 */
/**
 * What there is to choose, before anything is. When only a few are left and some are wheelchair
 * spaces and companion seats, the count is what a party without a wheelchair user can take, and
 * the rest are said to be kept: "Choose up to 2 seats on the plan. The other 4 places are for
 * wheelchair users and the people with them."
 */
function EmptyWords({ most, seats, kept }: { most: number; seats: number; kept: number }) {
  if (kept === 0) return <>{most === 1 ? "Choose the last one" : `Choose up to ${most}`} on the plan.</>;
  const forThem = "for wheelchair users and the people with them.";
  if (seats === 0) return <>The {kept === 1 ? "place left is" : `${kept} places left are`} {forThem}</>;
  const choose = seats === 1 ? "Choose the last seat" : `Choose up to ${Math.min(seats, MAX_SEATS)} seats`;
  return (
    <>
      {choose} on the plan. The other {kept === 1 ? "place is" : `${kept} places are`} {forThem}
    </>
  );
}

function Elsewhere({ showing, elsewhere }: { showing: Showing; elsewhere: OtherShowings | null }) {
  const today = useToday();
  if (!elsewhere) {
    return (
      <div className="booking-order__part">
        {/* The page's lead has said every showing this week is sold out. */}
        <h2 className="booking-order__heading">Other showings</h2>
        <ButtonLink wide to={dayPath(showing.date, today)}>
          See what's showing
        </ButtonLink>
      </div>
    );
  }

  // The page's lead has said how many have seats; the column gives the nearest as showtimes.
  const { date, nearest } = elsewhere;
  const sameDay = date === showing.date;

  return (
    <div className="booking-order__part">
      <h2 className="booking-order__heading">Other showings</h2>
      <p className="booking-order__note">
        {sameDay ? "" : `On ${weekdayName(date)}, the `}
        {sameDay ? "The " : ""}
        {nearest.length === 1 ? "closest" : "two closest"} to {clockTime(showing.time)}:
      </p>
      <div
        className="booking-order__showtimes"
        style={{ "--showtimes-floor": `${roomFloor(nearest)}px` } as React.CSSProperties}
      >
        <Showtimes showings={nearest} label={`Nearest showings of ${showing.film.title} with seats`} />
      </div>
      {/* The back link already goes to the day's listing: this goes on to the film's whole week. */}
      <ButtonLink wide to={filmPath(showing.film.slug)}>
        See every showing this week
      </ButtonLink>
    </div>
  );
}

/** "9:41", each digit in a cell as wide as a zero, so the time keeps still as it counts. */
export function Countdown({ seconds }: { seconds: number }) {
  return (
    <>
      {[...countdown(seconds)].map((character, index) =>
        /\d/.test(character) ? (
          <span key={index} className="booking-order__digit">
            {character}
          </span>
        ) : (
          character
        ),
      )}
    </>
  );
}

/**
 * The time left on the hold, at checkout, where the seat picker promised it: the time beside the
 * words, over the ten minutes drawn as ten marks that empty one by one, so from the first second
 * it reads as time and not as a rule. In the last minute the time and the last mark take the
 * exit sign's colour, at the same size, agreeing with the line at the page's Pay button,
 * which warns; at the end, "Hold ended" and nothing more: the page's notice says the rest.
 */
function HoldClock({ left, seats }: { left: number; seats: string[] }) {
  const state = left <= 0 ? "ended" : left <= HOLD_ENDING_SECONDS ? "ending" : "calm";
  const many = seats.length > 1;
  const minutes = HOLD_SECONDS / 60;

  return (
    <div className="booking-order__hold" data-state={state}>
      <p className="booking-order__hold-time">
        <span>{state === "ended" ? "Hold ended" : `${many ? "Seats" : "Seat"} held for`}</span>
        <strong role="timer" aria-live="off" aria-label={countdown(left)}>
          <Countdown seconds={left} />
        </strong>
      </p>
      <div className="booking-order__hold-marks" aria-hidden="true">
        {Array.from({ length: minutes }, (_, minute) => (
          <i
            key={minute}
            style={{ "--full": Math.min(1, Math.max(0, (left - minute * 60) / 60)) } as React.CSSProperties}
          />
        ))}
      </div>
      {state !== "ended" && (
        <p className="booking-order__hold-note">
          If the time runs out, {many ? "they go" : "it goes"} back on sale.
        </p>
      )}
    </div>
  );
}
