// What a film or showing address that leads nowhere can still say, as of today: a film's miss
// offers what the database has showing, a showing's says what became of it.
//
// Nothing here imports React Router, and the `.server` in the name keeps the database out of the
// browser's bundle.

import type { Cinema } from "~/data/cinemas";
import { today } from "~/data/clock.server";
import { guessFilm, type Missing } from "./missing";
import { getMissingShowing } from "./showings";
import { getListings } from "./showings.server";

/** A film address that names no film: what is showing instead, and the film it may have meant. */
export async function getFilmMiss(cinema: Cinema, slug: string): Promise<Missing> {
  const listings = await getListings(cinema, today());
  return {
    kind: "film",
    today: listings.films.length,
    opening: listings.opening.map(({ film, date }) => ({ title: film.title, date })),
    guess: guessFilm(slug),
  };
}

/** A showing address no page can open: what its id can still tell. */
export async function getShowingMiss(id: string): Promise<Missing> {
  return { kind: "showing", ...(await getMissingShowing(id, today())) };
}
