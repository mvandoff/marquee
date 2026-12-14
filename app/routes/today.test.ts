// The site on a day other than the pinned Sunday: the loaders, called the way the server calls
// them, against the seeded database, with today set as MARQUEE_TODAY sets it.

import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { bookings } from "~/data/bookings";
import { seed } from "../../db/seed";
import { emptyTestDatabase } from "../../db/testing";
import { loader as rootLoader } from "../root";
import { loader as homeLoader } from "./home/home";
import { loader as showingLoader } from "./showing/showing";
import { call } from "./testing";
import { loader as ticketLoader } from "./ticket/ticket";

const given = process.env.MARQUEE_TODAY;

beforeAll(async () => {
  await emptyTestDatabase();
  await seed();
}, 20_000);

afterEach(() => {
  process.env.MARQUEE_TODAY = given;
});

describe("on Tuesday 15 December", () => {
  test("the root says today is the 15th, for every page to read", async () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    expect((await call(rootLoader, "/", { params: {} })).data.today).toBe("2026-12-15");
  });

  test("the day picker runs from today, the 15th, to Monday the 21st, each day with showings", async () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    const { data } = await call(homeLoader, "/", { params: {} });
    expect(data.date).toBe("2026-12-15");
    expect(data.days.map((day: { date: string; isToday: boolean }) => [day.date, day.isToday])).toEqual([
      ["2026-12-15", true],
      ["2026-12-16", false],
      ["2026-12-17", false],
      ["2026-12-18", false],
      ["2026-12-19", false],
      ["2026-12-20", false],
      ["2026-12-21", false],
    ]);
    for (const day of data.days) {
      const { data: listings } = await call(homeLoader, `/?date=${day.date}`, { params: {} });
      expect([day.date, listings.date, listings.films.length > 0]).toEqual([day.date, day.date, true]);
    }
  });

  test("a showing on the 14th is over", async () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    const id = "broad-street-1214-1-1300";
    const answer = await call(showingLoader, `/showings/${id}`, { params: { id } });
    expect(answer.status).toBe(404);
    expect(answer.data).toMatchObject({ kind: "showing", state: "over", date: "2026-12-14" });
  });

  test("both of the fixture's tickets still open", async () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    for (const { code } of bookings) {
      const answer = await call(ticketLoader, `/tickets/${code}`, { params: { code } });
      expect([code, answer.status, answer.data.ticket.code]).toEqual([code, 200, code]);
    }
  });

  test("a day before it is not on sale, and the home page shows today in its place", async () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    expect((await call(homeLoader, "/?date=2026-12-14", { params: {} })).data.date).toBe("2026-12-15");
  });
});

describe("on a day whose week runs past the seeded days", () => {
  test("the site is pinned to Sunday 13 December, as with no real date at all", async () => {
    process.env.MARQUEE_TODAY = "2026-12-17";
    expect((await call(rootLoader, "/", { params: {} })).data.today).toBe("2026-12-13");
    const { data } = await call(homeLoader, "/", { params: {} });
    expect(data.date).toBe("2026-12-13");
    expect(data.days[0]).toMatchObject({ date: "2026-12-13", isToday: true });
    expect(data.days.at(-1).date).toBe("2026-12-19");
  });
});
