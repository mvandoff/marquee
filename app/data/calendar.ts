// The fixture's clock. Everything that needs "today" or the booking window reads it from here,
// so the seeded week, and the pages that show it, never drift with the real date.

/** Sunday 13 December 2026, ISO 8601. */
export const TODAY = "2026-12-13";

/** The Friday that Avengers: Doomsday and Dune: Part Three open. */
export const OPENING_DAY = "2026-12-18";

/** Customers can book for today and the six days after it. */
export const BOOKING_WINDOW_DAYS = 7;

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The bookable days, today first. */
export function bookingDays(): string[] {
  return Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => addDays(TODAY, i));
}

export function isBookable(iso: string): boolean {
  return bookingDays().includes(iso);
}
