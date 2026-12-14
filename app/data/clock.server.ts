// The one place the app reads the clock for today. The `.server` in the name keeps it out of the
// browser's bundle: a page gets today from the root loader, so the server and the browser never
// disagree about it at midnight or in another time zone.

import { todayFor } from "./calendar";
import { TIME_ZONE } from "./cinemas";

/** The date it is now at the cinemas, ISO 8601. */
function dateAtTheCinemas(now: Date): string {
  // en-CA writes a date year first, as ISO 8601 does.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Today, ISO 8601: the date at the cinemas, or MARQUEE_TODAY when that is set, for tests and for
 * trying a particular day. Either is today only while its week on sale is all seeded days; on any
 * other date today is the pinned Sunday 13 December 2026 (calendar.ts).
 */
export function today(now: Date = new Date()): string {
  return todayFor(process.env.MARQUEE_TODAY || dateAtTheCinemas(now));
}
