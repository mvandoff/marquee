// GET /v1/showtimes/:id/seats: a showing's room in brief, and which of its seats are free and
// which are taken right now.

import type { Route } from "./+types/showtime-seats";
import { getSeatAvailability } from "~/booking/seats.server";
import { answer, json, methodNotAllowed, notFound } from "../api";

export function loader({ params }: Route.LoaderArgs) {
  return answer(async () => {
    const found = await getSeatAvailability(params.id);
    if (!found) return notFound("No showing that can be booked has that id.");
    const { showing, room, available, taken } = found;
    const ofKind = (kind: string) => room.seats.filter((seat) => seat.kind === kind).map((seat) => seat.id);
    return json({
      showtimeId: showing.id,
      room: {
        size: room.size,
        rows: room.rows,
        seatCount: room.seats.length,
        wheelchairSpaces: ofKind("wheelchair"),
        companionSeats: ofKind("companion"),
      },
      seatsLeft: available.length,
      available,
      taken,
    });
  });
}

export function action() {
  return methodNotAllowed("GET");
}
