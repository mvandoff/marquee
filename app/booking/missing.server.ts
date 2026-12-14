// What a film address that names no film can still offer, from what the database has showing.
//
// Nothing here imports React Router, and the `.server` in the name keeps the database out of the
// browser's bundle.

import { TODAY } from "~/data/calendar";
import type { Cinema } from "~/data/cinemas";
import { guessFilm, type Missing } from "./missing";
import { getListings } from "./showings.server";

/** A film address that names no film: what is showing instead, and the film it may have meant. */
export async function getFilmMiss(cinema: Cinema, slug: string): Promise<Missing> {
  const listings = await getListings(cinema, TODAY);
  return {
    kind: "film",
    today: listings.films.length,
    opening: listings.opening.map(({ film, date }) => ({ title: film.title, date })),
    guess: guessFilm(slug),
  };
}
