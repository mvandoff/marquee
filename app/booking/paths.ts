// The address of every page and state, in one place. A link is built here and nowhere else, so
// a route can move without a hunt through the components.

import { TODAY } from "~/data/calendar";

/** Now showing on a day. Today has the bare address. */
export function dayPath(date: string, filmSlug?: string): string {
  return `${date === TODAY ? "/" : `/?date=${date}`}${filmSlug ? `#${filmSlug}` : ""}`;
}

/** A film and its week of showings. */
export function filmPath(slug: string): string {
  return `/films/${slug}`;
}

/**
 * The seat picker for a showing. `seats` opens it with those chosen; `taken` names the ones
 * that went to someone else since, which is the state a refused hold sends the customer back to.
 */
export function showingPath(id: string, chosen?: { seats?: string[]; taken?: string[] }): string {
  const query = new URLSearchParams();
  if (chosen?.seats?.length) query.set("seats", chosen.seats.join(","));
  if (chosen?.taken?.length) query.set("taken", chosen.taken.join(","));
  // Commas read better in an address than their escaped form, and mean nothing special in a query.
  const search = query.toString().replaceAll("%2C", ",");
  return `/showings/${id}${search ? `?${search}` : ""}`;
}

/** Checkout for a showing and the seats being held. */
export function checkoutPath(id: string, seats: string[]): string {
  return `/showings/${id}/checkout?seats=${seats.join(",")}`;
}

/** A confirmed booking's ticket. */
export function ticketPath(code: string): string {
  return `/tickets/${code}`;
}
