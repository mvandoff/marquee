import { useEffect, useRef, useState } from "react";
import { data, Form, redirect, useNavigation, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/checkout";
import { HOLD_ENDING_SECONDS, HOLD_SECONDS, type Payment, type PaymentErrors } from "~/booking/checkout";
import { clockTime, list, money } from "~/booking/format";
import { getShowingMiss } from "~/booking/missing";
import { checkoutPath, showingPath, ticketPath } from "~/booking/paths";
// The checkout the address describes, until this page opens on a booking's hold instead.
import { getCheckout, placeBooking, sentBack, TYPED_WHEN_EXPIRED } from "~/booking/query-checkout.server";
import { acrossWords, depthWords } from "~/booking/seats";
import { BookingOrder, Countdown } from "~/components/booking-order/booking-order";
import { useHold } from "~/components/booking-order/use-hold";
import { Button, ButtonLink } from "~/components/button/button";
import { Field, FieldRow } from "~/components/field/field";
import { HousePlan } from "~/components/house-plan/house-plan";
import { Notice } from "~/components/notice/notice";
import type { HeaderHandle } from "~/components/site-header/site-header";
import { BackLink } from "~/components/text-link/text-link";
import { rooms, type Room, type RoomSeat } from "~/data/rooms";
import "./checkout.css";

/**
 * The checkout the address asks for, or the way out of it: a seat someone else has booked sends
 * the customer back to the seat picker to see which, and an address with no seats to the picker.
 */
async function open(id: string, request: Request) {
  const address = new URL(request.url).searchParams;
  const checkout = await getCheckout(id, { seats: address.get("seats"), hold: address.get("hold") });
  if (!checkout) throw data(await getShowingMiss(id), { status: 404 });
  if (checkout.state === "refused") {
    throw redirect(showingPath(checkout.showing.id, { seats: checkout.kept, taken: checkout.taken }));
  }
  if (checkout.state === "empty") throw redirect(showingPath(checkout.showing.id));
  return { checkout, address };
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const { checkout, address } = await open(params.id, request);
  const hold = address.get("hold");
  return {
    order: checkout.order,
    // The form posts back to this checkout, built here rather than read from the request (whose
    // address is the data request's when the browser loads it), so server and browser agree on it.
    self:
      checkoutPath(
        checkout.order.showing.id,
        checkout.order.seats.map((seat) => seat.id),
      ) + (hold ? `&hold=${encodeURIComponent(hold)}` : ""),
    secondsLeft: checkout.state === "held" ? checkout.secondsLeft : 0,
    sentBack: sentBack(address.get("check")),
    // A hold that ran out while the form was being filled in: what had been typed, kept.
    typed: checkout.state === "expired" ? TYPED_WHEN_EXPIRED : null,
  };
}

function paymentFrom(form: FormData): Payment {
  const value = (name: string) => String(form.get(name) ?? "");
  return {
    name: value("name"),
    email: value("email"),
    card: value("card"),
    expiry: value("expiry"),
    securityCode: value("securityCode"),
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const { checkout } = await open(params.id, request);
  // Only reachable without JavaScript: the page stops the form being sent once the hold ends.
  if (checkout.state === "expired") return data({ expired: true as const }, { status: 409 });

  const payment = paymentFrom(await request.formData());
  const result = await placeBooking(checkout.order, payment);
  // Sent back as an ordinary answer, not a 400: a mistake in a field is part of the form working,
  // and a 4xx would have the browser log a failed request for it.
  if ("errors" in result) return { errors: result.errors, values: payment };
  throw redirect(ticketPath(result.code));
}

// A form sent back keeps the page as it is: the hold runs on, and nothing is fetched again.
export function shouldRevalidate({ formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return formMethod === "POST" ? false : defaultShouldRevalidate;
}

// The seats are at one cinema: the header names it rather than offering a switch that would leave them.
export const handle = {
  cinema: (data: Awaited<ReturnType<typeof loader>> | undefined) => data?.order.showing.cinema,
} satisfies HeaderHandle;

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: "Marquee Cinemas" }];
  const { film, time } = loaderData.order.showing;
  const seats = loaderData.order.seats.length === 1 ? "seat" : "seats";
  return [{ title: `Pay for your ${seats}: ${film.title}, ${clockTime(time)}` }];
}

/** Digits in fours as they are typed, "4242 4242 4242 4242", while the typing is at the end. */
function groupCardNumber(event: React.FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  if (input.selectionStart !== input.value.length || !/^[\d ]*$/.test(input.value)) return;
  input.value = input.value.replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** The slash after the month, "08/", as the second digit is typed or digits are pasted in. */
function slashExpiry(event: React.FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const adding = (event.nativeEvent as InputEvent).inputType?.startsWith("insert");
  if (adding && /^\d{2,4}$/.test(input.value))
    input.value = `${input.value.slice(0, 2)}/${input.value.slice(2)}`;
}

/**
 * Pixels a seat on the plan beside the form, by room. Wide, each room is drawn as deep as "Your
 * details" (its walls from the heading's cap to the Email box's foot); narrower, as large as the
 * space beside the form allows.
 */
const PLAN_UNITS: Record<Room["size"], [wide: number, middling: number, narrow: number]> = {
  large: [15, 12, 8],
  medium: [17, 15, 10],
  small: [20, 19, 13],
};

/** Where the seats are, in words a person can use: "F7 and F8 are halfway back, left of center." */
function whereTheyAre(room: Room, seats: RoomSeat[]): string {
  const ids = seats.map((seat) => seat.id);
  const oneRun = seats.every(
    (seat, index) =>
      index === 0 ||
      (seat.rowIndex === seats[0].rowIndex &&
        seat.block === seats[0].block &&
        seat.number === seats[index - 1].number + 1),
  );
  if (!oneRun) return `Your seats are in rows ${list([...new Set(seats.map((seat) => seat.row))])}.`;
  const verb = ids.length === 1 ? "is" : "are";
  return `${list(ids)} ${verb} ${depthWords(room, seats[0].rowIndex)}, ${acrossWords(room, seats)}.`;
}

function CheckoutPage({ loaderData, actionData }: Route.ComponentProps) {
  const { order } = loaderData;
  const { showing, seats } = order;
  const room = rooms[showing.room];
  const ids = seats.map((seat) => seat.id);
  const named = list(ids);
  const one = ids.length === 1;
  const yours = new Set(ids);
  const taken = new Set(showing.taken);

  // One clock for the page and the order. Each answer from the loader (a hold taken again) restarts it.
  const left = useHold(loaderData.secondsLeft, loaderData);
  const ended = left <= 0 || Boolean(actionData && "expired" in actionData);
  const ending = !ended && left <= HOLD_ENDING_SECONDS;

  // From the moment Pay is pressed until the ticket opens, the redirect's load included.
  const navigation = useNavigation();
  const paying = navigation.state !== "idle" && navigation.formMethod === "POST";

  const sent = actionData && "errors" in actionData ? actionData : loaderData.sentBack;
  const errors: PaymentErrors = sent?.errors ?? {};
  // What fills the fields as the page opens stays put when the hold is taken again: what was typed is kept.
  const [initial] = useState(() => sent?.values ?? loaderData.typed ?? undefined);
  const values = (actionData && "errors" in actionData ? actionData.values : undefined) ?? initial;
  const [typed, setTyped] = useState(Boolean(loaderData.typed));

  // Sent back with mistakes: the first field to put right takes the focus, the caret after what
  // was typed, where the missing part goes.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!sent) return;
    const field = form.current?.querySelector<HTMLInputElement>("[aria-invalid]");
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [sent]);

  // Two or more errors make the page too deep for the footer to start in the first screen: then
  // it starts clearly below it, never a few pixels into it.
  const long = Object.keys(errors).length >= 2;

  const changeSeats = showingPath(showing.id, { seats: ids });
  const plan = (unit: number, size: string) => (
    <HousePlan
      key={size}
      className={`checkout__plan checkout__plan--${size}`}
      room={room}
      unit={unit}
      light={showing.film.screenLight}
      picked
      released={ended}
      isSold={(id) => taken.has(id)}
      isYours={(id) => yours.has(id)}
    />
  );
  const [wide, middling, narrow] = PLAN_UNITS[room.size];

  return (
    <main className="page checkout" data-long={long || undefined}>
      <div className="checkout__work">
        <div className="checkout__layout">
          {/* Once the hold has ended the notice's buttons are the ways on; the slot stays, so nothing moves. */}
          <div className="checkout__back" data-hidden={ended || undefined}>
            <BackLink to={changeSeats}>Change seats</BackLink>
          </div>

          {/* One slot, the same height whichever fills it, so the form below never moves. */}
          <div className="checkout__lead" data-ended={ended || undefined}>
            <h1 className={ended ? "visually-hidden" : "checkout__title"}>
              Pay for your {one ? "seat" : "seats"}
            </h1>
            {ended ? (
              <Notice
                tone="urgent"
                title="Your hold has ended"
                actions={
                  <>
                    <ButtonLink to={checkoutPath(showing.id, ids)} replace preventScrollReset>
                      Hold {named} again
                    </ButtonLink>
                    <ButtonLink look="plain" size="small" to={changeSeats}>
                      Choose other seats
                    </ButtonLink>
                  </>
                }
              >
                <p>
                  {named} {one ? "was" : "were"} held for {HOLD_SECONDS / 60} minutes and {one ? "is" : "are"}{" "}
                  back on sale. Nothing was charged. No one has taken {one ? "it" : "them"} yet:{" "}
                  {typed
                    ? `hold ${one ? "it" : "them"} again and what you typed is kept.`
                    : `you can hold ${one ? "it" : "them"} again.`}
                </p>
              </Notice>
            ) : (
              // In the last minute it agrees, quietly: the line at Pay is the one that warns.
              <p className="checkout__intro" role="status">
                {ending
                  ? `Under a minute left to pay for ${named}.`
                  : `${named} ${one ? "is" : "are"} yours once you've paid.`}
              </p>
            )}
          </div>

          <Form
            method="post"
            action={loaderData.self}
            className="checkout__form"
            ref={form}
            noValidate
            onInput={() => setTyped(true)}
          >
            <fieldset className="checkout__fields" disabled={ended}>
              <legend className="visually-hidden">Your details and card</legend>

              <section className="checkout__group" aria-labelledby="checkout-details">
                <h2 className="checkout__heading" id="checkout-details">
                  Your details
                </h2>
                <Field
                  label="Name"
                  name="name"
                  autoComplete="name"
                  defaultValue={values?.name}
                  error={errors.name}
                />
                <Field
                  label="Email"
                  hint="Where we send the tickets."
                  name="email"
                  // Text with an email keyboard, not type="email", so the caret can be put after what was typed.
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  defaultValue={values?.email}
                  error={errors.email}
                />
              </section>

              <section className="checkout__group" aria-labelledby="checkout-card">
                <div className="checkout__head">
                  <h2 className="checkout__heading" id="checkout-card">
                    Card
                  </h2>
                  <p className="checkout__demo">This is a demonstration. No card is charged.</p>
                </div>
                <FieldRow columns="minmax(0, 1fr) 7rem 7rem">
                  <Field
                    label="Card number"
                    name="card"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    maxLength={23}
                    onInput={groupCardNumber}
                    defaultValue={values?.card}
                    error={errors.card}
                  />
                  <Field
                    label="Expiration date"
                    name="expiry"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    placeholder="MM/YY"
                    maxLength={7}
                    onInput={slashExpiry}
                    defaultValue={values?.expiry}
                    error={errors.expiry}
                  />
                  <Field
                    label="Security code"
                    name="securityCode"
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    maxLength={4}
                    defaultValue={values?.securityCode}
                    error={errors.securityCode}
                  />
                </FieldRow>
              </section>
            </fieldset>

            {/* Once the hold has ended there is nothing to pay for: the notice's button is the way on. */}
            {!ended && (
              <div className="checkout__pay">
                <Button type="submit" wide disabled={paying} aria-busy={paying || undefined}>
                  {paying ? "Paying" : `Pay ${money(order.total)}`}
                </Button>
                {/* What happens next; in the last minute, the time left, where the hand is. */}
                <p className="checkout__next" data-ending={ending || undefined}>
                  {ending ? (
                    <>
                      <Countdown seconds={left} /> left to pay for {named}.
                    </>
                  ) : (
                    "Your tickets arrive by email right away."
                  )}
                </p>
              </div>
            )}
          </Form>

          {/* Drawn in whole pixels, so a narrower window gets a plan drawn smaller rather than scaled. */}
          <figure className="checkout__room">
            {plan(wide, "wide")}
            {plan(middling, "middling")}
            {plan(narrow, "narrow")}
            <figcaption className="checkout__caption">{whereTheyAre(room, seats)}</figcaption>
          </figure>
        </div>
      </div>

      <aside className="checkout__side">
        <div className="checkout__order">
          <BookingOrder form="checkout" showing={showing} seats={seats} secondsLeft={ended ? 0 : left} />
        </div>
      </aside>
    </main>
  );
}

export default function Checkout(props: Route.ComponentProps) {
  // Other seats, or another showing, start the checkout afresh.
  const { showing, seats } = props.loaderData.order;
  const key = [showing.id, ...seats.map((seat) => seat.id)].join(" ");
  return <CheckoutPage key={key} {...props} />;
}
