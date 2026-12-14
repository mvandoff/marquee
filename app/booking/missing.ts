// What an address that leads nowhere can still say. A loader that finds nothing throws one of
// these with a 404, and the error page words its miss from it: a film address that names no film
// offers what is showing, a showing that is over names the film, a ticket's code no booking has
// says where the right code is, anything else is plainly nothing.
//
// Plain functions over the fixtures: nothing here imports React Router.

import { TODAY } from "~/data/calendar";
import type { Cinema } from "~/data/cinemas";
import { films } from "~/data/films";
import { getListings, getMissingShowing, type MissingShowing } from "./showings";
import { tidyCode } from "./tickets";

export type Missing =
  | { kind: "page" }
  | {
      kind: "film";
      /** How many films are showing today. */
      today: number;
      /** Films opening later in the bookable week, and the day each opens. */
      opening: { title: string; date: string }[];
      /** A film the address looks like it meant ("dune" for Dune: Part Three), or null. */
      guess: { slug: string; title: string } | null;
    }
  | ({ kind: "showing" } & MissingShowing)
  | {
      kind: "ticket";
      /** The code as the address has it, tidied ("NOPE-0000"), or "" when it has none worth repeating. */
      code: string;
    };

/** Letters and digits only, lower case: "Spider-Man" and "spiderman" read the same. */
function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The one film a mistyped or shortened film address most plainly meant, or null. */
function guessFilm(slug: string): { slug: string; title: string } | null {
  const typed = compact(slug);
  if (typed.length < 3) return null;
  const words = slug.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  const film = films.find(
    (candidate) =>
      compact(candidate.slug).includes(typed) ||
      words.some((word) => candidate.slug.split("-").includes(word)),
  );
  return film ? { slug: film.slug, title: film.title } : null;
}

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

/** A showing address no page can open: what its id can still tell. */
export async function getShowingMiss(id: string): Promise<Missing> {
  return { kind: "showing", ...(await getMissingShowing(id)) };
}

/** A ticket address whose code no booking has. */
export function getTicketMiss(code: string): Missing {
  return { kind: "ticket", code: tidyCode(code).slice(0, SHOWN_CODE) };
}

/** The most of a mistyped code worth repeating back. */
const SHOWN_CODE = 24;

export const missingPage: Missing = { kind: "page" };

/** The miss a 404 carries, read back from whatever a loader threw. */
export function readMissing(data: unknown): Missing {
  if (data && typeof data === "object" && "kind" in data) {
    const kind = (data as { kind: unknown }).kind;
    if (kind === "film" || kind === "showing" || kind === "ticket" || kind === "page") return data as Missing;
  }
  return missingPage;
}
