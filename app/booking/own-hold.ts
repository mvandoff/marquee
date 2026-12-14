// Which hold is this browser's. There are no accounts: a booking's id is all that says whose a
// hold is, and whoever has the id has the hold. Checkout carries it in its address. The seat
// picker's address names a showing, not a booking, so the browser carries the id there in a
// cookie, one for each showing it holds seats at, kept as long as a hold can last. The cookie
// only points: whether the booking is still a hold, and at which showing, is the database's to say.
//
// Plain functions over the Cookie header, with nothing from React Router.

import { HOLD_SECONDS, isBookingId, type HoldResult } from "./checkout";
import { checkoutPath, showingPath } from "./paths";
import { readCookies } from "./preferences";

function cookieName(showingId: string): string {
  return `hold-${showingId}`;
}

/** The booking this browser last held seats under at a showing, as its cookie has it, or null. */
export function readOwnHold(cookieHeader: string | null, showingId: string): string | null {
  const id = readCookies(cookieHeader).get(cookieName(showingId));
  return id && isBookingId(id) ? id : null;
}

/**
 * A Set-Cookie value that says a hold is this browser's, for as long as the hold can last. Secure
 * when the request came over HTTPS: whoever has the id has the hold, so it never goes out in clear.
 */
export function ownHoldCookie(showingId: string, bookingId: string, { secure = false } = {}): string {
  const cookie = `${cookieName(showingId)}=${bookingId}; Path=/; Max-Age=${HOLD_SECONDS}; HttpOnly; SameSite=Lax`;
  return secure ? `${cookie}; Secure` : cookie;
}

/**
 * Where asking for seats leads, and the headers to go there with. Held, to checkout on the new
 * booking, which the browser is told is its own. Refused, back to the seat picker with the seats
 * that went named. A choice no booking can hold (`asked`: no seats, unknown ones, too many) goes
 * back to the picker too, which opens on what it can keep of it. `secure`, when the request came
 * over HTTPS, makes the cookie Secure.
 */
export function afterHold(
  result: Exclude<HoldResult, { state: "not-found" }>,
  { asked = [], secure = false }: { asked?: string[]; secure?: boolean } = {},
): { path: string; headers: Record<string, string> } {
  if (result.state === "held") {
    return {
      path: checkoutPath(result.bookingId),
      headers: { "Set-Cookie": ownHoldCookie(result.order.showing.id, result.bookingId, { secure }) },
    };
  }
  if (result.state === "refused") {
    return { path: showingPath(result.showing.id, { seats: result.kept, taken: result.taken }), headers: {} };
  }
  return { path: showingPath(result.showing.id, { seats: asked }), headers: {} };
}
