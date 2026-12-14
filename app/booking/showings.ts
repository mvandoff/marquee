// Showings: what is on at a cinema on a day, a film's week there, and one showing by its id.
//
// A stub over the fixtures in app/data. It imports nothing from React Router and every function
// a loader calls is async, so the real booking service can replace it behind the same functions.

import { addDays, bookingDays, BOOKING_WINDOW_DAYS, isBookable, OPENING_DAY, TODAY } from "~/data/calendar";
import { cinemas, findCinema, type Cinema } from "~/data/cinemas";
import { films, type Film } from "~/data/films";
import { chance, soldSeats } from "~/data/occupancy";
import { rooms, type RoomSize } from "~/data/rooms";
import { priceFor, prices, programmeFor } from "~/data/schedule";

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
  /** Ids of the seats already sold. */
  taken: string[];
  seatCount: number;
  seatsLeft: number;
  status: ShowingStatus;
};

/** A showing as a listing needs it: no seat ids, just which are gone. */
export type ShowingSummary = Omit<Showing, "cinema" | "film" | "taken"> & {
  /** One character a seat, in the room's seat order: "1" is sold. */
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

function shiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Every showing at a cinema on a day, built from head office's programme and the fixture's occupancy. */
function showingsAt(cinema: Cinema, date: string): Showing[] {
  const cinemaIndex = cinemas.indexOf(cinema);
  return programmeFor(date).flatMap((slot) => {
    const film = films.find((candidate) => candidate.slug === slot.film);
    const size = cinema.screens[slot.screen - 1];
    if (!film || !size) return [];

    // Every cinema runs head office's programme a few minutes apart and sells it a little differently.
    const time = shiftTime(slot.time, (cinemaIndex % 3) * 5);
    const id = `${cinema.slug}-${date.slice(5).replace("-", "")}-${slot.screen}-${time.replace(":", "")}`;
    const drift = cinemaIndex === 0 ? 0 : (chance(`${id}/drift`) - 0.5) * 0.14;
    const sold = slot.sold >= 1 ? 1 : Math.min(0.98, Math.max(0.01, slot.sold + drift));

    const room = rooms[size];
    const taken = soldSeats(room, id, sold);
    const seatsLeft = room.seats.length - taken.size;
    return {
      id,
      cinema,
      film,
      date,
      time,
      screen: slot.screen,
      room: size,
      price: priceFor(time),
      taken: room.seats.filter((seat) => taken.has(seat.id)).map((seat) => seat.id),
      seatCount: room.seats.length,
      seatsLeft,
      status: statusFor(seatsLeft, room.seats.length),
    };
  });
}

function summarise({ cinema, film, taken, ...showing }: Showing): ShowingSummary {
  const gone = new Set(taken);
  return {
    ...showing,
    sold: rooms[showing.room].seats.map((seat) => (gone.has(seat.id) ? "1" : "0")).join(""),
  };
}

/** One film's showings out of a day's, earliest first. */
function showingsOf(film: Film, day: Showing[]): ShowingSummary[] {
  return day
    .filter((showing) => showing.film.slug === film.slug)
    .sort((a, b) => a.time.localeCompare(b.time))
    .map(summarise);
}

/** The day to show when the address names none, or one outside the booking window. */
export function resolveDate(date: string | null | undefined): string {
  return date && isBookable(date) ? date : TODAY;
}

/** The first bookable day after `date` on which a film has a showing with seats left. */
function nextDayWithSeats(cinema: Cinema, film: Film, date: string): string | null {
  return (
    bookingDays().find(
      (day) =>
        day > date &&
        showingsAt(cinema, day).some(
          (showing) => showing.film === film && showing.status !== "sold-out",
        ),
    ) ?? null
  );
}

/** What's on at a cinema on a day, in the order the films are billed. */
export async function getListings(cinema: Cinema, date: string): Promise<Listings> {
  const showings = showingsAt(cinema, date);
  const days = bookingDays().map((day) => ({
    date: day,
    isToday: day === TODAY,
    openings: films.filter((film) => film.releaseDate === day).length,
  }));

  return {
    cinema,
    date,
    days,
    films: films
      .map((film) => ({ film, showings: showingsOf(film, showings) }))
      .filter((listing) => listing.showings.length > 0)
      .map((listing) => ({
        ...listing,
        nextDayWithSeats: listing.showings.some((showing) => showing.status === "sold-out")
          ? nextDayWithSeats(cinema, listing.film, date)
          : null,
      })),
    opening: films
      .filter((film) => film.releaseDate > date && isBookable(film.releaseDate))
      .map((film) => {
        const onTheDay = showingsAt(cinema, film.releaseDate).filter(
          (showing) => showing.film === film,
        );
        return {
          film,
          date: film.releaseDate,
          showings: onTheDay.length,
          soldOut: onTheDay.filter((showing) => showing.status === "sold-out").length,
        };
      }),
    prices,
  };
}

/** One film and its showings at a cinema across the bookable week, or null when there is no such film. */
export async function getFilmPage(cinema: Cinema, slug: string): Promise<FilmPage | null> {
  const film = films.find((candidate) => candidate.slug === slug);
  if (!film) return null;
  return {
    cinema,
    film,
    days: bookingDays().map((date) => ({
      date,
      isToday: date === TODAY,
      showings: showingsOf(film, showingsAt(cinema, date)),
    })),
    opens: film.releaseDate > TODAY ? film.releaseDate : null,
    prices,
    nextOnSale: { date: addDays(TODAY, BOOKING_WINDOW_DAYS), from: addDays(TODAY, 1) },
  };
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

/** One showing, found by its id, or null when there is no such showing. */
export async function getShowing(id: string): Promise<Showing | null> {
  const read = readShowingId(id);
  if (!read || !isBookable(read.date)) return null;
  return showingsAt(read.cinema, read.date).find((showing) => showing.id === id) ?? null;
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

export async function getMissingShowing(id: string): Promise<MissingShowing> {
  const read = readShowingId(id);
  if (!read) return { state: "unknown" };
  const { cinema, date, time, screen } = read;
  const where = { cinema: cinema.name, date, time, screen };
  if (date < TODAY) {
    // The programme is the same every week of its kind, so a day gone can still say what played.
    const played = showingsAt(cinema, date).find((showing) => showing.id === id);
    if (!played) return { state: "unknown" };
    return { state: "over", film: { slug: played.film.slug, title: played.film.title }, ...where };
  }
  if (!isBookable(date)) {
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

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Where else to see a film when one showing of it is sold out, or null when nowhere this week. */
export async function getOtherShowings(showing: Showing): Promise<OtherShowings | null> {
  const withSeats = (date: string) =>
    showingsOf(showing.film, showingsAt(showing.cinema, date)).filter(
      (other) => other.status !== "sold-out" && other.id !== showing.id,
    );
  let date = showing.date;
  let showings = withSeats(date);
  if (showings.length === 0) {
    const next = nextDayWithSeats(showing.cinema, showing.film, showing.date);
    if (!next) return null;
    date = next;
    showings = withSeats(next);
  }
  const distance = (other: ShowingSummary) => Math.abs(minutes(other.time) - minutes(showing.time));
  const nearest = [...showings]
    .sort((a, b) => distance(a) - distance(b) || a.time.localeCompare(b.time))
    .slice(0, 2)
    .sort((a, b) => a.time.localeCompare(b.time));
  return { date, showings, nearest };
}
