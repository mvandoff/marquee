// The fixture's calendar: the days the seed fills, the week on sale from a given today, and which
// day today is. The clock itself is read on the server only, in clock.server.ts: everything else
// is handed today, so the browser never works it out for itself.

/** The first day the seed fills: Sunday 13 December 2026, ISO 8601. */
const FIRST_SEEDED_DAY = "2026-12-13";

/** How many days the seed fills, from the first. */
const SEEDED_DAY_COUNT = 10;

/** The Friday that Avengers: Doomsday and Dune: Part Three open. */
export const OPENING_DAY = "2026-12-18";

/** Customers can book for today and the six days after it. */
export const BOOKING_WINDOW_DAYS = 7;

/** Today on any date whose week the seed doesn't fill: the first seeded day. */
export const PINNED_TODAY = FIRST_SEEDED_DAY;

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The days the seed fills with showings, whatever today is: 13 to 22 December 2026. */
export const SEEDED_DAYS: readonly string[] = Array.from({ length: SEEDED_DAY_COUNT }, (_, i) =>
  addDays(FIRST_SEEDED_DAY, i),
);

/** The bookable days from `today`, today first. */
export function bookingDays(today: string): string[] {
  return Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => addDays(today, i));
}

export function isBookable(iso: string, today: string): boolean {
  return bookingDays(today).includes(iso);
}

/**
 * Which day is today, given the date it is: that date while its week on sale is all seeded days,
 * else the pinned Sunday, so the site always opens on a full week of showings. Anything that isn't
 * an ISO 8601 date is no seeded day, so it pins too.
 */
export function todayFor(date: string): string {
  // A seeded day first: only a real date has a week to count.
  return SEEDED_DAYS.includes(date) && bookingDays(date).every((day) => SEEDED_DAYS.includes(day))
    ? date
    : PINNED_TODAY;
}
