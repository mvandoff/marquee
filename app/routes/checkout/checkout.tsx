import { useEffect, useEffectEvent, useRef, useState } from "react";
import { data, Form, redirect, useNavigation, useRevalidator, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/checkout";
import { HOLD_ENDING_SECONDS, HOLD_SECONDS, shapeExpiry, type Payment, type PaymentErrors } from "~/booking/checkout";
import { cancelHold, confirmBooking, getCheckout, holdAgain } from "~/booking/checkout.server";
import { clockTime, list, money } from "~/booking/format";
import { missingPage } from "~/booking/missing";
import { afterHold } from "~/booking/own-hold";
import { checkoutPath, showingPath, ticketPath } from "~/booking/paths";
import { overHttps } from "~/booking/preferences";
import { acrossWords, depthWords } from "~/booking/seats";
import { BookingOrder, Countdown } from "~/components/booking-order/booking-order";
import { useHold } from "~/components/booking-order/use-hold";
import { Button, ButtonLink } from "~/components/button/button";
import { useSending } from "~/components/button/use-sending";
import { Field, FieldRow } from "~/components/field/field";
import { HousePlan } from "~/components/house-plan/house-plan";
import { Notice } from "~/components/notice/notice";
import type { HeaderHandle } from "~/components/site-header/site-header";
import { BackButton } from "~/components/text-link/text-link";
import { rooms, type Room, type RoomSeat } from "~/data/rooms";
import "./checkout.css";

/**
 * Checkout opens on a booking's hold, while it stands or once it has run out. Any other booking
 * has somewhere better to be: a paid one goes to its ticket, and one whose seats can't simply be
 * held again goes to the seat picker.
 */
export async function loader({ params }: Route.LoaderArgs) {
  const checkout = await getCheckout(params.bookingId);
  if (!checkout) throw data(missingPage, { status: 404 });
  const { showing, seats } = checkout.order;

  if (checkout.state === "confirmed") throw redirect(ticketPath(checkout.code));
  // The customer gave the seats up: the picker has them chosen again, if they are still free.
  if (checkout.state === "cancelled") throw redirect(showingPath(showing.id, { seats: seats.map((seat) => seat.id) }));
  // The hold ran out and someone else has some of the seats: the picker says which.
  if (checkout.state === "expired" && checkout.taken.length > 0) {
    throw redirect(showingPath(showing.id, { seats: checkout.kept, taken: checkout.taken }));
  }

  return {
    bookingId: checkout.bookingId,
    order: checkout.order,
    // By the database's clock, as everything about a hold's time is: the page counts down from it.
    secondsLeft: checkout.state === "held" ? checkout.secondsLeft : 0,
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

/**
 * The page's three forms post here. "Change seats" gives the hold up, "Hold again" holds a
 * run-out booking's seats afresh, and the payment form, which names no intent, pays.
 */
export async function action({ params, request }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "change-seats") {
    const result = await cancelHold(params.bookingId);
    if (result.state === "not-found") throw data(missingPage, { status: 404 });
    if (result.state === "confirmed") return redirect(ticketPath(result.code));
    // Given up now or ended before, the seats are for choosing again.
    return redirect(showingPath(result.showingId, { seats: result.seats }));
  }

  if (intent === "hold-again") {
    const result = await holdAgain(params.bookingId);
    if (result.state === "not-found") throw data(missingPage, { status: 404 });
    if (result.state === "already-confirmed") return redirect(ticketPath(result.code));
    const { path, headers } = afterHold(result, { secure: overHttps(request) });
    return redirect(path, { headers });
  }

  const payment = paymentFrom(form);
  const result = await confirmBooking(params.bookingId, payment);
  switch (result.state) {
    // Paid for now, or before (the button pressed twice, or in another tab): its ticket either way.
    case "confirmed":
    case "already-confirmed":
      return redirect(ticketPath(result.code));
    // Sent back as an ordinary answer, not a 400: a mistake in a field is part of the form working,
    // and a 4xx would have the browser log a failed request for it.
    case "invalid":
      return { errors: result.errors, values: payment };
    // The hold ran out before the payment arrived: nothing was sold, and nothing typed goes back out.
    case "expired":
      return data({ expired: true as const }, { status: 409 });
    case "cancelled":
      return redirect(showingPath(result.showingId, { seats: result.seats }));
    case "not-found":
      throw data(missingPage, { status: 404 });
  }
}

// A payment refused because the hold ran out (409) has the page ask again how the booking stands,
// which no other failed request does: its seats may have gone to someone else since.
export function shouldRevalidate({ actionStatus, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return actionStatus === 409 || defaultShouldRevalidate;
}

// The seats are at one cinema: the header names it rather than offering a switch that would leave them.
export const handle = {
  cinema: (data: Awaited<ReturnType<typeof loader>> | undefined) => data?.order.showing.cinema,
} satisfies HeaderHandle;

// The page is one booking's, the hold it is checking out and its payment form: no shared cache may keep it.
export function headers(): HeadersInit {
  return { "Cache-Control": "private, no-store" };
}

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

/** "MM/YY" as it is typed or pasted in: the slash after the month, and only one. */
function slashExpiry(event: React.FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const caret = input.selectionStart ?? input.value.length;
  const shaped = shapeExpiry(input.value, caret, (event.nativeEvent as InputEvent).inputType);
  if (shaped.value === input.value && shaped.caret === caret) return;
  input.value = shaped.value;
  input.setSelectionRange(shaped.caret, shaped.caret);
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

/**
 * Once the hold has ended, asks the server again how the booking stands, since its seats may have
 * gone to someone else since: when the page's own count runs out (`ranOut`), and whenever the
 * customer comes back to the tab. The loader answers. Seats someone else has send the page to the
 * picker to see which; seats still free leave the page as it is, and nothing more is asked until
 * the customer comes back again. Nothing is asked while a form is on its way (`onItsWay`): its
 * answer says how the booking stands.
 */
function useAskAgain(ended: boolean, ranOut: boolean, onItsWay: () => boolean) {
  const { revalidate } = useRevalidator();
  const navigation = useNavigation();
  const asking = useRef(false);
  const ask = useEffectEvent(() => {
    if (asking.current || onItsWay() || navigation.state !== "idle") return;
    asking.current = true;
    revalidate().finally(() => {
      asking.current = false;
    });
  });

  useEffect(() => {
    if (ranOut) ask();
  }, [ranOut]);

  useEffect(() => {
    if (!ended) return;
    // Coming back to the tab fires both: the second finds the first still asking.
    const back = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [ended]);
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

  // One clock for the page and the order, counting down from what the database said was left.
  // Each answer from the loader (a hold taken again, a form sent back) starts it from that.
  const left = useHold(loaderData.secondsLeft, loaderData);
  const ended = left <= 0 || Boolean(actionData && "expired" in actionData);
  const ending = !ended && left <= HOLD_ENDING_SECONDS;

  // The page's forms all post here. From the moment one is sent until the page it leads to opens,
  // the redirect's load included, its button says so and none of them can be sent again.
  const self = checkoutPath(loaderData.bookingId);
  const { sending, send, onItsWay } = useSending(self);

  // The page's own count ran out, where the server last said there was time left.
  const ranOut = left <= 0 && loaderData.secondsLeft > 0;
  useAskAgain(ended, ranOut, onItsWay);

  const intent = sending && String(sending.get("intent") ?? "pay");
  const paying = intent === "pay";
  const holding = intent === "hold-again";

  const sent = actionData && "errors" in actionData ? actionData : null;
  const errors: PaymentErrors = sent?.errors ?? {};
  // The fields keep what is typed in them for as long as the page stands, a hold taken again
  // included: nothing remounts. Only a page the server renders afresh needs it sent back.
  const values = sent?.values;
  const [typed, setTyped] = useState(false);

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

  // Once the hold has ended there is nothing to give up: the way to other seats is a plain link.
  const otherSeats = showingPath(showing.id, { seats: ids });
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
            {/* Going back gives the hold up, so the seats are on sale again at once. */}
            <Form method="post" action={self} onSubmit={send({ replace: true })}>
              <BackButton name="intent" value="change-seats" disabled={Boolean(sending)}>
                Change seats
              </BackButton>
            </Form>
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
                    <Form
                      method="post"
                      action={self}
                      className="checkout__again"
                      onSubmit={send({ replace: true, preventScrollReset: true })}
                    >
                      <Button
                        type="submit"
                        name="intent"
                        value="hold-again"
                        disabled={holding}
                        aria-busy={holding || undefined}
                      >
                        {holding ? `Holding ${named}` : `Hold ${named} again`}
                      </Button>
                    </Form>
                    <ButtonLink look="plain" size="small" to={otherSeats}>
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
            action={self}
            className="checkout__form"
            ref={form}
            noValidate
            // The ticket takes this page's place: a paid checkout is nowhere to come back to.
            onSubmit={send({ replace: true })}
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
