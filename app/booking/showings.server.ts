// Showings as the database has them now: what is on at a cinema on a day, a film's week there,
// one showing by its id, and which seats of each are taken.
//
// The showings and their seats are rows in Postgres. The cinemas, films, room plans and the
// calendar are the app's own data (app/data), which a row names by id. Nothing here imports
// React Router, and the `.server` in the name keeps the database out of the browser's bundle.

import type pg from "pg";
import { addDays, bookingDays, BOOKING_WINDOW_DAYS, isBookable } from "~/data/calendar";
import { findCinema, type Cinema } from "~/data/cinemas";
import { today } from "~/data/clock.server";
import { films, type Film } from "~/data/films";
import { rooms, type RoomSize } from "~/data/rooms";
import { prices } from "~/data/schedule";
import { pool } from "../../db/pool";
import {
  statusFor,
  type FilmPage,
  type Listings,
  type OtherShowings,
  type Showing,
  type ShowingSummary,
} from "./showings";

/** The pool, or one transaction's connection. */
export type Database = Pick<pg.Pool | pg.PoolClient, "query">;

/**
 * Which rows of `showtime_seats` have their seat right now: one that is confirmed, or held with
 * time still on the hold, by the database's own clock. A hold that has run out stops counting the
 * moment it does, whether or not anything has marked it expired yet. The first condition repeats
 * the unique index's own, so the index answers the query.
 */
const TAKEN = "status IN ('Held', 'Confirmed') AND (status = 'Confirmed' OR held_until > now())";

/** Showings, each with the ids of its taken seats. */
const SHOWINGS = `
  SELECT id, cinema_id, film_slug, date, time, screen, room, price_cents,
         ARRAY(SELECT seat_id FROM showtime_seats WHERE showtime_id = showtimes.id AND ${TAKEN}) AS taken
    FROM showtimes`;

type Row = {
  id: string;
  cinema_id: string;
  film_slug: string;
  date: string;
  time: string;
  screen: number;
  room: RoomSize;
  price_cents: number;
  taken: string[];
};

/** A row as the showing it is. Null when it names a cinema or a film the app doesn't have. */
function toShowing(row: Row): Showing | null {
  const cinema = findCinema(row.cinema_id);
  const film = films.find((candidate) => candidate.slug === row.film_slug);
  if (!cinema || !film) return null;

  const room = rooms[row.room];
  const gone = new Set(row.taken);
  const taken = room.seats.filter((seat) => gone.has(seat.id)).map((seat) => seat.id);
  const seatCount = room.seats.length;
  const seatsLeft = seatCount - taken.length;
  return {
    id: row.id,
    cinema,
    film,
    date: row.date,
    time: row.time,
    screen: row.screen,
    room: row.room,
    price: row.price_cents,
    taken,
    seatCount,
    seatsLeft,
    status: statusFor(seatsLeft, seatCount),
  };
}

/**
 * One showing by its id, whatever day it is on: the one a booking is for. Null when the database
 * has none. Given a transaction's connection, it reads what that transaction sees.
 */
export async function findShowing(id: string, db: Database = pool): Promise<Showing | null> {
  const { rows } = await db.query<Row>(`${SHOWINGS} WHERE id = $1`, [id]);
  return rows.length > 0 ? toShowing(rows[0]) : null;
}

/** One showing a customer can book, found by its id, or null when there is no such showing. */
export async function getShowing(id: string): Promise<Showing | null> {
  const showing = await findShowing(id);
  return showing && isBookable(showing.date, today()) ? showing : null;
}

/**
 * A cinema's showings on the days given, or one film's of them, in one query however many there
 * are. By day, each day's earliest first; a day with none is an empty list.
 */
async function showingsOn(cinema: Cinema, days: string[], film?: Film): Promise<Map<string, Showing[]>> {
  const { rows } = await pool.query<Row>(
    `${SHOWINGS}
      WHERE cinema_id = $1 AND date = ANY($2::date[]) AND ($3::text IS NULL OR film_slug = $3)
      ORDER BY date, time, screen`,
    [cinema.slug, days, film?.slug ?? null],
  );
  const byDay = new Map<string, Showing[]>(days.map((day) => [day, []]));
  for (const row of rows) {
    const showing = toShowing(row);
    if (showing) byDay.get(showing.date)?.push(showing);
  }
  return byDay;
}

function summarise({ cinema, film, taken, ...showing }: Showing): ShowingSummary {
  const gone = new Set(taken);
  return {
    ...showing,
    sold: rooms[showing.room].seats.map((seat) => (gone.has(seat.id) ? "1" : "0")).join(""),
  };
}

/** One film's showings out of a day's, as a listing gives them. */
function showingsOf(film: Film, day: Showing[]): ShowingSummary[] {
  return day.filter((showing) => showing.film === film).map(summarise);
}

/** The first of the days after `date` on which a film has a showing with seats left. */
function nextDayWithSeats(week: Map<string, Showing[]>, film: Film, date: string): string | null {
  for (const [day, showings] of week) {
    if (day > date && showings.some((showing) => showing.film === film && showing.status !== "sold-out")) return day;
  }
  return null;
}

/** What's on at a cinema on a day, in the order the films are billed. */
export async function getListings(cinema: Cinema, date: string): Promise<Listings> {
  // The whole bookable week at once: the day itself, the days a sold-out film still has seats,
  // and the day each film still to open opens.
  const now = today();
  const week = await showingsOn(cinema, bookingDays(now));
  const showings = week.get(date) ?? [];
  const days = bookingDays(now).map((day) => ({
    date: day,
    isToday: day === now,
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
          ? nextDayWithSeats(week, listing.film, date)
          : null,
      })),
    opening: films
      .filter((film) => film.releaseDate > date && isBookable(film.releaseDate, now))
      .map((film) => {
        const onTheDay = (week.get(film.releaseDate) ?? []).filter((showing) => showing.film === film);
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
  const now = today();
  const week = await showingsOn(cinema, bookingDays(now), film);
  return {
    cinema,
    film,
    days: [...week].map(([date, showings]) => ({ date, isToday: date === now, showings: showings.map(summarise) })),
    opens: film.releaseDate > now ? film.releaseDate : null,
    prices,
    nextOnSale: { date: addDays(now, BOOKING_WINDOW_DAYS), from: addDays(now, 1) },
  };
}

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Where else to see a film when one showing of it is sold out, or null when nowhere this week. */
export async function getOtherShowings(showing: Showing): Promise<OtherShowings | null> {
  // The showing's own day and the bookable days after it, earliest first.
  const days = bookingDays(today()).filter((day) => day >= showing.date);
  const rest = await showingsOn(showing.cinema, days, showing.film);
  for (const [date, onTheDay] of rest) {
    const showings = onTheDay.filter((other) => other.status !== "sold-out" && other.id !== showing.id).map(summarise);
    if (showings.length === 0) continue;

    const distance = (other: ShowingSummary) => Math.abs(minutes(other.time) - minutes(showing.time));
    const nearest = [...showings]
      .sort((a, b) => distance(a) - distance(b) || a.time.localeCompare(b.time))
      .slice(0, 2)
      .sort((a, b) => a.time.localeCompare(b.time));
    return { date, showings, nearest };
  }
  return null;
}
