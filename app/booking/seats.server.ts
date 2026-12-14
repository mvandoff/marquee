// The seat picker: one showing's room as it opens, and which of its seats are free, read from the
// database as it is now.
//
// Nothing here imports React Router, and the `.server` in the name keeps the database out of the
// browser's bundle.

import { rooms } from "~/data/rooms";
import { heldSeats } from "./checkout.server";
import { MAX_SEATS, parseSeats, suggestReplacement, type SeatAvailability, type SeatPicker } from "./seats";
import { withFree, withTaken } from "./showings";
import { getOtherShowings, getShowing } from "./showings.server";

/**
 * A showing as the seat picker opens on it. `seats` is what the customer had chosen and
 * `justTaken` is what went to someone else in the meantime: both come from the address, which is
 * where a refused hold puts them.
 *
 * `ownHold` is the booking this customer already holds seats under at the showing, when they have
 * one: its seats are theirs, so they open as free to them, and as their chosen seats when the
 * address chooses none. A customer who comes back from checkout is never shut out of their own seats.
 */
export async function getSeatPicker(
  id: string,
  chosen: { seats: string | null; justTaken: string | null },
  ownHold?: string | null,
): Promise<SeatPicker | null> {
  // Their own seats first: should the hold end between the two reads, the seats are free to anyone.
  const own = ownHold ? await heldSeats(ownHold, id) : [];
  const found = await getShowing(id);
  if (!found) return null;
  const showing = withFree(found, own);

  const room = rooms[showing.room];
  const justTaken =
    showing.status === "sold-out" ? [] : parseSeats(room, chosen.justTaken).filter((seat) => !own.includes(seat));
  // The seats the address says went to someone else are shown as gone, whatever has become of them since.
  const shown = withTaken(showing, justTaken);
  const asked = parseSeats(room, chosen.seats);
  const picked = (asked.length > 0 ? asked : own).filter((seat) => !shown.taken.includes(seat)).slice(0, MAX_SEATS);

  return {
    showing: shown,
    picked,
    justTaken,
    replacement: suggestReplacement(room, shown.taken, picked, justTaken),
    elsewhere: shown.status === "sold-out" ? await getOtherShowings(found) : null,
  };
}

/** Which of a showing's seats are free and which are taken right now, or null when there is no such showing. */
export async function getSeatAvailability(id: string): Promise<SeatAvailability | null> {
  const showing = await getShowing(id);
  if (!showing) return null;
  const room = rooms[showing.room];
  const taken = new Set(showing.taken);
  return {
    showing,
    room,
    available: room.seats.filter((seat) => !taken.has(seat.id)).map((seat) => seat.id),
    taken: showing.taken,
  };
}
