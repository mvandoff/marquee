// POST /v1/bookings/:id/confirm: pays for a hold that stands, and the seats are sold.

import type { Route } from "./+types/booking-confirm";
import { confirmBooking } from "~/booking/checkout.server";
import { answer, fail, json, methodNotAllowed, notFound, optionalText, readBody } from "../api";

export function loader() {
  return methodNotAllowed("POST");
}

export function action({ params, request }: Route.ActionArgs) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  return answer(async () => {
    const body = await readBody(request);
    const result = await confirmBooking(params.id, {
      name: optionalText(body, "name"),
      email: optionalText(body, "email"),
      card: optionalText(body, "card"),
      expiry: optionalText(body, "expiry"),
      securityCode: optionalText(body, "securityCode"),
    });
    switch (result.state) {
      case "confirmed":
        return json({
          bookingId: result.bookingId,
          code: result.code,
          status: "Confirmed",
          showtimeId: result.showingId,
          seats: result.seats,
          paidCents: result.paid,
          bookedAt: result.bookedAt,
        });
      case "invalid":
        return fail(400, "invalid-payment", "Some of the payment details need putting right.", { errors: result.errors });
      case "expired":
        return fail(409, "hold-expired", "The hold ran out before payment arrived. Nothing was sold.");
      case "cancelled":
        return fail(409, "hold-cancelled", "The hold was cancelled. Nothing was sold.");
      case "already-confirmed":
        return fail(409, "already-confirmed", "This booking is already paid for.", { code: result.code });
      case "not-found":
        return notFound("No booking has that id.");
    }
  });
}
