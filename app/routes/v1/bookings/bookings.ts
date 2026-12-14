// POST /v1/bookings: holds seats at a showing for ten minutes, all of them or none.

import type { Route } from "./+types/bookings";
import { createHold } from "~/booking/checkout.server";
import { list } from "~/booking/format";
import { answer, fail, json, methodNotAllowed, notFound, readBody, text, texts } from "../api";

export function loader() {
  return methodNotAllowed("POST");
}

export function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  return answer(async () => {
    const body = await readBody(request);
    const result = await createHold(text(body, "showtimeId"), texts(body, "seats"));
    switch (result.state) {
      case "held":
        return json(
          {
            bookingId: result.bookingId,
            showtimeId: result.order.showing.id,
            status: "Held",
            seats: result.order.seats.map((seat) => seat.id),
            totalCents: result.order.total,
            heldUntil: result.heldUntil,
            secondsLeft: result.secondsLeft,
          },
          201,
          { Location: `/v1/bookings/${result.bookingId}` },
        );
      case "refused":
        return fail(409, "seats-taken", `${list(result.taken)} ${result.taken.length === 1 ? "is" : "are"} taken. Nothing was held.`, {
          taken: result.taken,
          kept: result.kept,
        });
      case "invalid":
        return fail(
          400,
          "invalid-seats",
          result.unknown.length > 0 ? `This room has no seat ${list(result.unknown)}.` : "Ask for at least one seat.",
          { unknown: result.unknown },
        );
      case "too-many":
        return fail(400, "too-many-seats", `One booking holds at most ${result.most} seats.`, { most: result.most });
      case "not-found":
        return notFound("No showing that can be booked has that id.");
    }
  });
}
