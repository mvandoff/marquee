// A film address that names no film: what the error page can still offer, from the database.

import { beforeAll, expect, test } from "bun:test";
import { defaultCinema } from "~/data/cinemas";
import { emptyTestDatabase } from "../../db/testing";
import { getFilmMiss } from "./missing.server";
import { addShowtimes } from "./testing";

beforeAll(async () => {
  await emptyTestDatabase();
  // Today at Broad Street: two showings of one film and one of another. And one on opening day.
  await addShowtimes(
    "broad-street-1213-1-1100",
    "broad-street-1213-1-1430",
    "broad-street-1213-2-1200",
    "broad-street-1218-2-1345",
  );
});

test("counts the films showing today, and names the ones opening later in the week", async () => {
  expect(await getFilmMiss(defaultCinema, "no-such-film")).toEqual({
    kind: "film",
    today: 2,
    opening: [
      { title: "Avengers: Doomsday", date: "2026-12-18" },
      { title: "Dune: Part Three", date: "2026-12-18" },
    ],
    guess: null,
  });
});

test("guesses the film a shortened address meant", async () => {
  expect(await getFilmMiss(defaultCinema, "dune")).toMatchObject({
    guess: { slug: "dune-part-three", title: "Dune: Part Three" },
  });
});
