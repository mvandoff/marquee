// Showings read from the database: the same listings the fixture gives once it is seeded, and
// seats that come and go as they are held, paid for, given up and left to run out.

import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { bookings } from "~/data/bookings";
import { bookingDays } from "~/data/calendar";
import { today } from "~/data/clock.server";
import { cinemas, defaultCinema, type Cinema } from "~/data/cinemas";
import { films, type Film } from "~/data/films";
import { rooms } from "~/data/rooms";
import { prices } from "~/data/schedule";
import { showtimesAt, type Showtime } from "~/data/showtimes";
import { pool } from "../../db/pool";
import { seed } from "../../db/seed";
import { emptyTestDatabase } from "../../db/testing";
import { statusFor, type ShowingSummary } from "./showings";
import { getFilmPage, getListings, getOtherShowings, getShowing } from "./showings.server";
import { addShowtimes, claim, fixtureShowtime, sellAtBoxOffice } from "./testing";

/** The tests' today, Sunday 13 December 2026 (db/test-setup.ts). */
const TODAY = today();

/** Dune: Part Three on opening day, in a large room. The fixture's example ticket has its F7 and F8. */
const MATINEE = "broad-street-1218-2-1345";
/** Avengers: Doomsday on opening night: sold out. */
const SOLD_OUT = "broad-street-1218-1-1945";

const booked = new Map(bookings.map((booking) => [booking.showing, booking.seats]));

/** The seats of a showing nobody can have once the fixture is seeded: what it sold, and what its bookings took. */
function seededTaken(showtime: Showtime): string[] {
  const taken = new Set([...showtime.taken, ...(booked.get(showtime.id) ?? [])]);
  return rooms[showtime.room].seats.filter((seat) => taken.has(seat.id)).map((seat) => seat.id);
}

/** A showing as a listing should give it, worked out from the fixture alone. */
function seededSummary(showtime: Showtime): ShowingSummary {
  const room = rooms[showtime.room];
  const taken = new Set(seededTaken(showtime));
  const seatsLeft = room.seats.length - taken.size;
  return {
    id: showtime.id,
    date: showtime.date,
    time: showtime.time,
    screen: showtime.screen,
    room: showtime.room,
    price: showtime.price,
    seatCount: room.seats.length,
    seatsLeft,
    status: statusFor(seatsLeft, room.seats.length),
    sold: room.seats.map((seat) => (taken.has(seat.id) ? "1" : "0")).join(""),
  };
}

/** A film's showings at a cinema on a day, earliest first, from the fixture alone. */
function seededShowings(cinema: Cinema, film: Film, date: string): ShowingSummary[] {
  return showtimesAt(cinema, date)
    .filter((showtime) => showtime.film === film)
    .sort((a, b) => a.time.localeCompare(b.time))
    .map(seededSummary);
}

const hasSeats = (showing: ShowingSummary) => showing.status !== "sold-out";

/** Takes away whatever a test added to the seeded database. */
let seededSeats = 0;
async function backToSeed() {
  await pool.query("DELETE FROM showtime_seats WHERE id > $1", [seededSeats]);
  await pool.query("DELETE FROM bookings WHERE code IS NULL");
}

/** Every seat of a showing that is still free. */
async function freeSeats(id: string): Promise<string[]> {
  const showing = await getShowing(id);
  return rooms[showing!.room].seats.map((seat) => seat.id).filter((seat) => !showing!.taken.includes(seat));
}

describe("with the fixture seeded", () => {
  beforeAll(async () => {
    await emptyTestDatabase();
    seededSeats = (await seed()).seats;
  });
  afterEach(backToSeed);

  describe("getShowing", () => {
    test("is the showing as the fixture has it, with the cinema and film it is at", async () => {
      const fixture = fixtureShowtime(MATINEE);
      const showing = await getShowing(MATINEE);
      expect(showing).toEqual({
        id: MATINEE,
        cinema: defaultCinema,
        film: films.find((film) => film.slug === "dune-part-three")!,
        date: "2026-12-18",
        time: "13:45",
        screen: 2,
        room: "large",
        price: 1250,
        taken: seededTaken(fixture),
        seatCount: 210,
        seatsLeft: 210 - seededTaken(fixture).length,
        status: "open",
      });
    });

    test("counts the seats of the fixture's own booking as taken", async () => {
      const showing = await getShowing(MATINEE);
      expect(fixtureShowtime(MATINEE).taken).not.toContain("F7");
      expect(showing?.taken).toContain("F7");
      expect(showing?.taken).toContain("F8");
    });

    test("lists the taken seats in the room's own order", async () => {
      const showing = await getShowing(MATINEE);
      const order = rooms.large.seats.map((seat) => seat.id);
      expect(showing!.taken).toEqual([...showing!.taken].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    });

    test("is sold out when every seat has gone", async () => {
      expect(await getShowing(SOLD_OUT)).toMatchObject({ seatsLeft: 0, status: "sold-out" });
    });

    test("is every showing of the week, at every cinema, as the fixture has it", async () => {
      for (const cinema of [cinemas[0], cinemas[4], cinemas[7]]) {
        for (const date of [TODAY, "2026-12-15", "2026-12-19"]) {
          for (const showtime of showtimesAt(cinema, date).filter((_, index) => index % 5 === 0)) {
            const { taken, ...rest } = showtime;
            expect(await getShowing(showtime.id)).toMatchObject({ ...rest, taken: seededTaken(showtime) });
          }
        }
      }
    });

    test("is null for an id no showing has", async () => {
      expect(await getShowing("broad-street-1218-2-0300")).toBeNull();
      expect(await getShowing("nope")).toBeNull();
      expect(await getShowing("")).toBeNull();
    });

    test("is null for a showing on a day that can't be booked, though the database has it", async () => {
      const later = { ...fixtureShowtime(MATINEE), id: "broad-street-1225-2-1345", date: "2026-12-25" };
      await addShowtimes(later);
      try {
        expect(await getShowing(later.id)).toBeNull();
      } finally {
        await pool.query("DELETE FROM showtimes WHERE id = $1", [later.id]);
      }
    });

    test("takes one query", async () => {
      const queries = spyOn(pool, "query");
      try {
        await getShowing(MATINEE);
        expect(queries).toHaveBeenCalledTimes(1);
      } finally {
        queries.mockRestore();
      }
    });
  });

  describe("which seats are taken", () => {
    const taken = async () => (await getShowing(MATINEE))!.taken;

    test("a seat held with time left is taken", async () => {
      expect(await taken()).not.toContain("A3");
      await claim(MATINEE, ["A3"], "Held", 30);
      expect(await taken()).toContain("A3");
    });

    test("a seat whose hold has run out is free, before anything has marked the hold expired", async () => {
      await claim(MATINEE, ["A3"], "Held", -1);
      expect(await taken()).not.toContain("A3");
    });

    test("a seat whose hold expired or was cancelled is free", async () => {
      await claim(MATINEE, ["A3"], "Expired", -60);
      await claim(MATINEE, ["A4"], "Cancelled", 300);
      expect(await taken()).not.toContain("A3");
      expect(await taken()).not.toContain("A4");
    });

    test("a seat held again after an earlier hold ended is taken once", async () => {
      await claim(MATINEE, ["A3"], "Expired", -60);
      await claim(MATINEE, ["A3"], "Cancelled", 300);
      await claim(MATINEE, ["A3"], "Held", 300);
      expect((await taken()).filter((seat) => seat === "A3")).toEqual(["A3"]);
    });

    test("a sold seat is taken", async () => {
      await sellAtBoxOffice(MATINEE, ["A3"]);
      expect(await taken()).toContain("A3");
    });

    test("the count of seats left and how the showing is selling follow", async () => {
      const before = await getShowing(MATINEE);
      const free = await freeSeats(MATINEE);

      await claim(MATINEE, free.slice(0, free.length - 20));
      expect(await getShowing(MATINEE)).toMatchObject({ seatsLeft: 20, status: "few", seatCount: before!.seatCount });

      await sellAtBoxOffice(MATINEE, free.slice(-20));
      expect(await getShowing(MATINEE)).toMatchObject({ seatsLeft: 0, status: "sold-out" });
    });
  });

  describe("getListings", () => {
    test("lists every cinema's every day as the fixture has it", async () => {
      for (const cinema of cinemas) {
        for (const date of bookingDays(TODAY)) {
          const listings = await getListings(cinema, date);
          const expected = films
            .map((film) => ({ film, showings: seededShowings(cinema, film, date) }))
            .filter((listing) => listing.showings.length > 0);

          expect(listings.cinema).toBe(cinema);
          expect(listings.date).toBe(date);
          expect(listings.films.map((listing) => listing.film)).toEqual(expected.map((listing) => listing.film));
          expect(listings.films.map((listing) => listing.showings)).toEqual(expected.map((listing) => listing.showings));
        }
      }
    }, 60_000);

    test("points a film with a sold-out showing to the next day it has seats, and no other film anywhere", async () => {
      for (const cinema of [cinemas[0], cinemas[3]]) {
        for (const date of bookingDays(TODAY)) {
          const listings = await getListings(cinema, date);
          for (const { film, showings, nextDayWithSeats } of listings.films) {
            const next = showings.some((showing) => !hasSeats(showing))
              ? (bookingDays(TODAY).find((day) => day > date && seededShowings(cinema, film, day).some(hasSeats)) ?? null)
              : null;
            expect([cinema.slug, date, film.slug, nextDayWithSeats]).toEqual([cinema.slug, date, film.slug, next]);
          }
        }
      }
    });

    test("on opening Friday, Avengers has sold-out showings and Saturday still has seats", async () => {
      const listings = await getListings(defaultCinema, "2026-12-18");
      const avengers = listings.films.find((listing) => listing.film.slug === "avengers-doomsday")!;
      expect(avengers.showings.filter((showing) => showing.status === "sold-out").map((showing) => showing.time)).toEqual([
        "18:00",
        "19:45",
        "21:15",
      ]);
      expect(avengers.nextDayWithSeats).toBe("2026-12-19");
    });

    test("names the films that open later in the week, with their showings that day and how many are sold out", async () => {
      const listings = await getListings(defaultCinema, TODAY);
      expect(listings.opening.map(({ film, ...rest }) => ({ film: film.slug, ...rest }))).toEqual([
        { film: "avengers-doomsday", date: "2026-12-18", showings: 9, soldOut: 3 },
        { film: "dune-part-three", date: "2026-12-18", showings: 9, soldOut: 2 },
      ]);
      expect((await getListings(defaultCinema, "2026-12-18")).opening).toEqual([]);
    });

    test("gives the week's days and what a seat costs", async () => {
      const listings = await getListings(defaultCinema, "2026-12-15");
      expect(listings.days).toEqual(
        bookingDays(TODAY).map((date) => ({ date, isToday: date === TODAY, openings: date === "2026-12-18" ? 2 : 0 })),
      );
      expect(listings.prices).toBe(prices);
    });

    test("shows a seat as taken the moment it is held, and free again when the hold has run out", async () => {
      const seat = rooms.large.seats.findIndex((candidate) => candidate.id === "A3");
      const dune = async () =>
        (await getListings(defaultCinema, "2026-12-18")).films
          .flatMap((listing) => listing.showings)
          .find((showing) => showing.id === MATINEE)!;
      const before = await dune();
      expect(before.sold[seat]).toBe("0");

      const hold = await claim(MATINEE, ["A3"]);
      expect(await dune()).toMatchObject({ seatsLeft: before.seatsLeft - 1 });
      expect((await dune()).sold[seat]).toBe("1");

      await pool.query("UPDATE showtime_seats SET held_until = now() - interval '1 second' WHERE booking_id = $1", [hold]);
      expect(await dune()).toEqual(before);
    });

    test("a showing that sells out while the page is up is listed as sold out, with the next day to try", async () => {
      // Hexed plays Broad Street three times on Sunday and again on Monday.
      const hexed = async () => (await getListings(defaultCinema, TODAY)).films.find((listing) => listing.film.slug === "hexed")!;
      const before = await hexed();
      expect(before.nextDayWithSeats).toBeNull();
      const first = before.showings[0];

      await claim(first.id, await freeSeats(first.id));

      const after = await hexed();
      expect(after.showings[0]).toMatchObject({ id: first.id, seatsLeft: 0, status: "sold-out" });
      expect(after.showings[0].sold).toBe("1".repeat(first.seatCount));
      expect(after.nextDayWithSeats).toBe("2026-12-14");
    });

    test("takes one query for the whole page, however many showings it lists", async () => {
      const queries = spyOn(pool, "query");
      try {
        const listings = await getListings(defaultCinema, "2026-12-18");
        expect(listings.films.flatMap((listing) => listing.showings).length).toBeGreaterThan(30);
        expect(queries).toHaveBeenCalledTimes(1);
      } finally {
        queries.mockRestore();
      }
    });
  });

  describe("getFilmPage", () => {
    test("is the film's week at the cinema as the fixture has it, a day at a time", async () => {
      for (const cinema of [cinemas[0], cinemas[5]]) {
        for (const film of films) {
          const page = await getFilmPage(cinema, film.slug);
          expect(page?.cinema).toBe(cinema);
          expect(page?.film).toBe(film);
          expect(page?.days).toEqual(
            bookingDays(TODAY).map((date) => ({ date, isToday: date === TODAY, showings: seededShowings(cinema, film, date) })),
          );
        }
      }
    });

    test("says when a film still to open opens, and when the next day goes on sale", async () => {
      expect(await getFilmPage(defaultCinema, "dune-part-three")).toMatchObject({
        opens: "2026-12-18",
        prices,
        nextOnSale: { date: "2026-12-20", from: "2026-12-14" },
      });
      expect(await getFilmPage(defaultCinema, "hexed")).toMatchObject({ opens: null });
    });

    test("is null for a film there isn't, without asking the database", async () => {
      const queries = spyOn(pool, "query");
      try {
        expect(await getFilmPage(defaultCinema, "dune")).toBeNull();
        expect(queries).not.toHaveBeenCalled();
      } finally {
        queries.mockRestore();
      }
    });

    test("shows a seat as taken the moment it is held", async () => {
      const matinee = async () =>
        (await getFilmPage(defaultCinema, "dune-part-three"))!.days
          .flatMap((day) => day.showings)
          .find((showing) => showing.id === MATINEE)!;
      const before = await matinee();
      await claim(MATINEE, ["A3", "A4"]);
      expect(await matinee()).toMatchObject({ seatsLeft: before.seatsLeft - 2 });
    });

    test("takes one query for the whole week", async () => {
      const queries = spyOn(pool, "query");
      try {
        await getFilmPage(defaultCinema, "avengers-doomsday");
        expect(queries).toHaveBeenCalledTimes(1);
      } finally {
        queries.mockRestore();
      }
    });
  });

  describe("getOtherShowings", () => {
    test("for a sold-out showing, gives the film's other showings that day with seats, and the two nearest in time", async () => {
      const showing = (await getShowing(SOLD_OUT))!;
      const others = await getOtherShowings(showing);

      const expected = seededShowings(defaultCinema, showing.film, "2026-12-18").filter(hasSeats);
      expect(others?.date).toBe("2026-12-18");
      expect(others?.showings).toEqual(expected);
      expect(expected.map((other) => other.time)).toEqual(["10:00", "11:30", "13:15", "14:45", "16:30", "23:00"]);
      // 4:30 pm and 11 pm are each three and a quarter hours from 7:45 pm.
      expect(others?.nearest.map((other) => other.time)).toEqual(["16:30", "23:00"]);
    });

    test("takes one query", async () => {
      const showing = (await getShowing(SOLD_OUT))!;
      const queries = spyOn(pool, "query");
      try {
        await getOtherShowings(showing);
        expect(queries).toHaveBeenCalledTimes(1);
      } finally {
        queries.mockRestore();
      }
    });
  });
});

describe("getOtherShowings, for a film with two showings a day", () => {
  // Elsinore at Broad Street on opening weekend: Screen 8, a small room, at 1 pm and 6 pm.
  const FRIDAY = ["broad-street-1218-8-1300", "broad-street-1218-8-1800"];
  const SATURDAY = ["broad-street-1219-8-1300", "broad-street-1219-8-1800"];
  const everySeat = rooms.small.seats.map((seat) => seat.id);

  beforeAll(async () => {
    await emptyTestDatabase();
    await addShowtimes(...FRIDAY, ...SATURDAY);
  });
  afterEach(() => pool.query("TRUNCATE showtime_seats, bookings"));

  const others = async (id: string) => getOtherShowings((await getShowing(id))!);

  test("gives the one other showing that day", async () => {
    await sellAtBoxOffice(FRIDAY[0], everySeat);
    const elsewhere = await others(FRIDAY[0]);
    expect(elsewhere?.date).toBe("2026-12-18");
    expect(elsewhere?.showings.map((showing) => showing.id)).toEqual([FRIDAY[1]]);
    expect(elsewhere?.nearest.map((showing) => showing.id)).toEqual([FRIDAY[1]]);
  });

  test("goes on to the next day with seats when the rest of the day is sold out, held seats counting as sold", async () => {
    await sellAtBoxOffice(FRIDAY[0], everySeat);
    await claim(FRIDAY[1], everySeat.slice(0, 8));
    await sellAtBoxOffice(FRIDAY[1], everySeat.slice(8));

    const elsewhere = await others(FRIDAY[0]);

    expect(elsewhere?.date).toBe("2026-12-19");
    expect(elsewhere?.showings.map((showing) => showing.id)).toEqual(SATURDAY);
    expect(elsewhere?.nearest.map((showing) => showing.id)).toEqual(SATURDAY);
  });

  test("never looks back to a day before the showing's own", async () => {
    await sellAtBoxOffice(SATURDAY[0], everySeat);
    await sellAtBoxOffice(SATURDAY[1], everySeat);
    expect(await others(SATURDAY[0])).toBeNull();
  });

  test("is null when every other showing this week is sold out", async () => {
    for (const id of [...FRIDAY, ...SATURDAY]) await sellAtBoxOffice(id, everySeat);
    expect(await others(FRIDAY[0])).toBeNull();
  });

  test("offers the showing again once a hold on it has run out", async () => {
    await sellAtBoxOffice(FRIDAY[0], everySeat);
    await claim(FRIDAY[1], everySeat, "Held", -1);
    expect((await others(FRIDAY[0]))?.showings.map((showing) => showing.id)).toEqual([FRIDAY[1]]);
  });
});
