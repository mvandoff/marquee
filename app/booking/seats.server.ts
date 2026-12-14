// The seat picker: one showing's room as it opens, read from the database as it is now.
//
// Nothing here imports React Router, and the `.server` in the name keeps the database out of the
// browser's bundle.

import { rooms } from "~/data/rooms";
import { MAX_SEATS, parseSeats, suggestReplacement, type SeatPicker } from "./seats";
import { withTaken } from "./showings";
import { getOtherShowings, getShowing } from "./showings.server";

/**
 * A showing as the seat picker opens on it. `seats` is what the customer had chosen and
 * `justTaken` is what went to someone else in the meantime: both come from the address, which is
 * where a refused hold puts them.
 */
export async function getSeatPicker(
  id: string,
  chosen: { seats: string | null; justTaken: string | null },
): Promise<SeatPicker | null> {
  const showing = await getShowing(id);
  if (!showing) return null;

  const room = rooms[showing.room];
  const justTaken = showing.status === "sold-out" ? [] : parseSeats(room, chosen.justTaken);
  // The seats the address says went to someone else are shown as gone, whatever has become of them since.
  const shown = withTaken(showing, justTaken);
  const picked = parseSeats(room, chosen.seats)
    .filter((seat) => !shown.taken.includes(seat))
    .slice(0, MAX_SEATS);

  return {
    showing: shown,
    picked,
    justTaken,
    replacement: suggestReplacement(room, shown.taken, picked, justTaken),
    elsewhere: shown.status === "sold-out" ? await getOtherShowings(showing) : null,
  };
}
