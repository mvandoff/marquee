// POST /v1/bookings/:id/cancel: gives up a hold, and its seats are back on sale at once.

import type { Route } from "./+types/booking-cancel";
import { cancelHold } from "~/booking/checkout.server";
import { answer, fail, json, methodNotAllowed, notFound } from "../api";

export function loader() {
  return methodNotAllowed("POST");
}

export function action({ params, request }: Route.ActionArgs) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  return answer(async () => {
    const result = await cancelHold(params.id);
    if (result.state === "not-found") return notFound("No booking has that id.");
    if (result.state === "confirmed") {
      return fail(409, "already-confirmed", "This booking is paid for, so it can't be cancelled here.", { code: result.code });
    }
    if (result.state === "ended" && result.was === "expired") {
      return fail(409, "hold-expired", "The hold had already run out. Its seats are back on sale.");
    }
    // Cancelled now, or before: asked again, the answer is the same.
    return json({ bookingId: result.bookingId, showtimeId: result.showingId, status: "Cancelled", seats: result.seats });
  });
}
