// The address of every page and state, in one place. A link is built here and nowhere else, so
// a route can move without a hunt through the components.

/** Now showing today: the bare address. */
export function nowShowingPath(): string {
  return "/";
}

/** Now showing on a day, given which day is today. Today has the bare address. */
export function dayPath(date: string, today: string, filmSlug?: string): string {
  return `${date === today ? nowShowingPath() : `/?date=${date}`}${filmSlug ? `#${filmSlug}` : ""}`;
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

/** Checkout for a booking: the hold on its seats while the customer pays. */
export function checkoutPath(bookingId: string): string {
  return `/checkout/${bookingId}`;
}

/** A confirmed booking's ticket. */
export function ticketPath(code: string): string {
  return `/tickets/${code}`;
}
