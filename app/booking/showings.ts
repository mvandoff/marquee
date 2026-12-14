// Showings: what a showing, a day's listings and a film's week are, how a showing is said to be
// selling, and what a showing's id can tell by itself.
//
// Types and plain functions, as much use in the browser as on the server. Nothing here imports
// React Router. The showings themselves, and which of their seats are taken, are read from the
// database in showings.server.ts.

import { addDays, BOOKING_WINDOW_DAYS, isBookable, OPENING_DAY } from "~/data/calendar";
import { findCinema, type Cinema } from "~/data/cinemas";
import type { Film } from "~/data/films";
import { rooms, type RoomSize } from "~/data/rooms";
import { showtimesAt } from "~/data/showtimes";

export type ShowingStatus = "open" | "few" | "sold-out";

export type Showing = {
  id: string;
  cinema: Cinema;
  film: Film;
  /** ISO 8601 date. */
  date: string;
  /** 24-hour, "19:45". */
  time: string;
  screen: number;
  room: RoomSize;
  /** One seat, in cents. */
  price: number;
  /** Ids of the seats nobody else can have: sold, or held while someone pays. In the room's seat order. */
  taken: string[];
  seatCount: number;
  seatsLeft: number;
  status: ShowingStatus;
};

/** A showing as a listing needs it: no seat ids, just which are gone. */
export type ShowingSummary = Omit<Showing, "cinema" | "film" | "taken"> & {
  /** One character a seat, in the room's seat order: "1" is taken. */
  sold: string;
};

export type FilmListing = {
  film: Film;
  showings: ShowingSummary[];
  /** When some of the day's showings are sold out: the next bookable day the film has seats, or null. */
  nextDayWithSeats: string | null;
};

export type Day = {
  date: string;
  isToday: boolean;
  /** How many films open that day. */
  openings: number;
};

export type Listings = {
  cinema: Cinema;
  date: string;
  days: Day[];
  films: FilmListing[];
  /** Films that open later in the week: the day they open, their showings that day, and how many of those are sold out. */
  opening: { film: Film; date: string; showings: number; soldOut: number }[];
  /** What a seat costs: one price before `eveningFrom`, another from then on. In cents. */
  prices: { matinee: number; evening: number; eveningFrom: string };
};

export type FilmDay = { date: string; isToday: boolean; showings: ShowingSummary[] };

export type FilmPage = {
  cinema: Cinema;
  film: Film;
  /** Every bookable day, today first. A day the film doesn't play has no showings. */
  days: FilmDay[];
  /** The day it opens, when that is still to come. */
  opens: string | null;
  /** What a seat costs, as in `Listings`. */
  prices: Listings["prices"];
  /** The first day past the bookable week, and the day it goes on sale: the window moves on a day at a time. */
  nextOnSale: { date: string; from: string };
};

/**
 * A showing with this many seats left, or fewer, is nearly full. A count, not a share of the room:
 * what a customer weighs is whether their party still fits, and on a page of showings side by side
 * the red counts must all be smaller than the plain ones.
 */
export const FEW_LEFT = 20;

/** How a showing is selling, from the seats it has left. */
export function statusFor(seatsLeft: number, seatCount: number): ShowingStatus {
  if (seatsLeft === 0 || seatCount === 0) return "sold-out";
  return seatsLeft <= FEW_LEFT ? "few" : "open";
}

/** A showing with these seats taken too: what is left, and how it is selling, counted again. */
export function withTaken(showing: Showing, seats: string[]): Showing {
  const gone = new Set([...showing.taken, ...seats]);
  const taken = rooms[showing.room].seats.filter((seat) => gone.has(seat.id)).map((seat) => seat.id);
  const seatsLeft = showing.seatCount - taken.length;
  return { ...showing, taken, seatsLeft, status: statusFor(seatsLeft, showing.seatCount) };
}

/** A showing with these seats free again: what is left, and how it is selling, counted again. */
export function withFree(showing: Showing, seats: string[]): Showing {
  const taken = showing.taken.filter((seat) => !seats.includes(seat));
  const seatsLeft = showing.seatCount - taken.length;
  return { ...showing, taken, seatsLeft, status: statusFor(seatsLeft, showing.seatCount) };
}

/** The day to show, given which day is today, when the address names none or one outside the booking window. */
export function resolveDate(date: string | null | undefined, today: string): string {
  return date && isBookable(date, today) ? date : today;
}

/**
 * What a showing's id says, whether or not there is such a showing: "broad-street-1218-2-1345"
 * is Broad Street, December 18, Screen 2, 1:45 pm. Null when it isn't a showing's id at all.
 */
export function readShowingId(
  id: string,
): { cinema: Cinema; date: string; screen: number; time: string } | null {
  const match = /^(.+)-(\d{2})(\d{2})-(\d)-(\d{2})(\d{2})$/.exec(id);
  if (!match) return null;
  const cinema = findCinema(match[1]);
  const [month, day, hours, mins] = [match[2], match[3], match[5], match[6]].map(Number);
  if (!cinema || month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || mins > 59) return null;
  const date = `${OPENING_DAY.slice(0, 4)}-${match[2]}-${match[3]}`;
  // A date that doesn't exist, like February 30, isn't one.
  if (addDays(date, 0) !== date) return null;
  return { cinema, date, screen: Number(match[4]), time: `${match[5]}:${match[6]}` };
}

/**
 * What became of a showing no page can open, as far as its id can tell: one that played on a day
 * already gone, a day not yet on sale, a bookable day with nothing at that time, or an id that
 * names no showing at all.
 */
export type MissingShowing =
  | { state: "unknown" }
  | {
      state: "over";
      film: { slug: string; title: string };
      cinema: string;
      date: string;
      time: string;
      screen: number;
    }
  | { state: "later"; date: string; onSale: string }
  | { state: "none"; cinema: string; date: string; time: string; screen: number };

/** What became of a showing no page can open, given which day is today. */
export async function getMissingShowing(id: string, today: string): Promise<MissingShowing> {
  const read = readShowingId(id);
  if (!read) return { state: "unknown" };
  const { cinema, date, time, screen } = read;
  const where = { cinema: cinema.name, date, time, screen };
  if (date < today) {
    // The programme is the same every week of its kind, so a day gone can still say what played.
    const played = showtimesAt(cinema, date).find((showtime) => showtime.id === id);
    if (!played) return { state: "unknown" };
    return { state: "over", film: { slug: played.film.slug, title: played.film.title }, ...where };
  }
  if (!isBookable(date, today)) {
    // The window moves on a day at a time: a day goes on sale a week before it.
    return { state: "later", date, onSale: addDays(date, 1 - BOOKING_WINDOW_DAYS) };
  }
  return { state: "none", ...where };
}

export type OtherShowings = {
  /** The showing's own day when the film has other showings with seats on it, else the next day it has. */
  date: string;
  /** That day's showings of the film with seats left, earliest first. */
  showings: ShowingSummary[];
  /** The two nearest in time of day to the sold-out showing (one when there is only one), earliest first. */
  nearest: ShowingSummary[];
};
