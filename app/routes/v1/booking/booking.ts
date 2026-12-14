// GET /v1/bookings/:id: a booking as it stands. A hold whose time has run out is Expired from that
// moment, whether or not anything has marked it so yet.

import type { Route } from "./+types/booking";
import { getCheckout } from "~/booking/checkout.server";
import { answer, json, methodNotAllowed, notFound, statusWord } from "../api";

export function loader({ params }: Route.LoaderArgs) {
  return answer(async () => {
    const checkout = await getCheckout(params.id);
    if (!checkout) return notFound("No booking has that id.");
    const held = checkout.state === "held" ? checkout : null;
    return json({
      bookingId: checkout.bookingId,
      showtimeId: checkout.order.showing.id,
      status: statusWord(checkout.state),
      seats: checkout.order.seats.map((seat) => seat.id),
      // Once paid for, what was paid.
      totalCents: checkout.order.total,
      heldUntil: held?.heldUntil ?? null,
      secondsLeft: held?.secondsLeft ?? null,
      code: checkout.state === "confirmed" ? checkout.code : null,
    });
  });
}

export function action() {
  return methodNotAllowed("GET");
}
