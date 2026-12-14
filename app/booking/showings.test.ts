import { describe, expect, test } from "bun:test";
import { defaultCinema } from "~/data/cinemas";
import { films } from "~/data/films";
import { FEW_LEFT, getMissingShowing, readShowingId, resolveDate, statusFor, withFree, withTaken, type Showing } from "./showings";

/** The day the tests were written for. */
const TODAY = "2026-12-13";

describe("statusFor", () => {
  test("is sold out with no seat left", () => {
    expect(statusFor(0, 210)).toBe("sold-out");
    expect(statusFor(0, 0)).toBe("sold-out");
  });

  test(`is nearly full with ${FEW_LEFT} seats left or fewer, whatever the room's size`, () => {
    expect(statusFor(1, 210)).toBe("few");
    expect(statusFor(FEW_LEFT, 210)).toBe("few");
    expect(statusFor(FEW_LEFT, 78)).toBe("few");
  });

  test("is open with more than that", () => {
    expect(statusFor(FEW_LEFT + 1, 210)).toBe("open");
  });
});

describe("withFree", () => {
  const showing: Showing = {
    id: "broad-street-1218-8-1300",
    cinema: defaultCinema,
    film: films[0],
    date: "2026-12-18",
    time: "13:00",
    screen: 8,
    room: "small",
    price: 1250,
    taken: ["A2", "B1", "C5"],
    seatCount: 78,
    seatsLeft: 75,
    status: "open",
  };

  test("takes seats out of the taken ones and counts what is left again", () => {
    expect(withFree(showing, ["B1", "C5"])).toEqual({ ...showing, taken: ["A2"], seatsLeft: 77 });
  });

  test("makes nothing of a seat that was free already, and leaves the showing it was given as it was", () => {
    expect(withFree(showing, ["H3"])).toEqual(showing);
    expect(withFree(showing, [])).toEqual(showing);
    expect(showing.taken).toEqual(["A2", "B1", "C5"]);
  });

  test("says how the showing is selling now", () => {
    const soldOut = { ...showing, taken: ["A2"], seatCount: 1, seatsLeft: 0, status: "sold-out" as const };
    expect(withFree(soldOut, ["A2"])).toMatchObject({ taken: [], seatsLeft: 1, status: "few" });
  });
});

describe("withTaken", () => {
  const showing: Showing = {
    id: "broad-street-1218-8-1300",
    cinema: defaultCinema,
    film: films[0],
    date: "2026-12-18",
    time: "13:00",
    screen: 8,
    room: "small",
    price: 1250,
    taken: ["A2", "C5"],
    seatCount: 78,
    seatsLeft: 76,
    status: "open",
  };

  test("adds seats to the taken ones, in the room's order, and counts what is left again", () => {
    expect(withTaken(showing, ["H3", "B1"])).toEqual({ ...showing, taken: ["A2", "B1", "C5", "H3"], seatsLeft: 74 });
  });

  test("counts a seat already taken once, and leaves the showing it was given as it was", () => {
    expect(withTaken(showing, ["C5", "C6"])).toMatchObject({ taken: ["A2", "C5", "C6"], seatsLeft: 75 });
    expect(showing.taken).toEqual(["A2", "C5"]);
  });

  test("says how the showing is selling now", () => {
    const most = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10"];
    const rows = ["B", "C", "D", "E", "F", "G"].flatMap((row) => most.map((seat) => seat.replace("B", row)));
    expect(withTaken(showing, rows)).toMatchObject({ seatsLeft: 17, status: "few" });
  });
});

describe("readShowingId", () => {
  test("reads the cinema, day, screen and time out of a showing's id", () => {
    expect(readShowingId("broad-street-1218-2-1345")).toMatchObject({
      cinema: { slug: "broad-street" },
      date: "2026-12-18",
      screen: 2,
      time: "13:45",
    });
  });

  test("is null for anything that isn't a showing's id", () => {
    expect(readShowingId("")).toBeNull();
    expect(readShowingId("broad-street")).toBeNull();
    expect(readShowingId("nowhere-1218-2-1345")).toBeNull();
    expect(readShowingId("broad-street-1318-2-1345")).toBeNull();
    expect(readShowingId("broad-street-0230-2-1345")).toBeNull();
    expect(readShowingId("broad-street-1218-2-2545")).toBeNull();
  });
});

test("resolveDate keeps a bookable day and falls back to today for any other", () => {
  expect(resolveDate("2026-12-18", TODAY)).toBe("2026-12-18");
  expect(resolveDate("2026-12-25", TODAY)).toBe("2026-12-13");
  expect(resolveDate("yesterday", TODAY)).toBe("2026-12-13");
  expect(resolveDate(null, TODAY)).toBe("2026-12-13");
});

describe("getMissingShowing", () => {
  test("names the film that played, for a showing on a day already gone", async () => {
    // Saturday 12 December ran the weekend programme: Screen 2 at noon was Focker In-Law.
    expect(await getMissingShowing("broad-street-1212-2-1200", TODAY)).toEqual({
      state: "over",
      film: { slug: "focker-in-law", title: "Focker In-Law" },
      cinema: "Broad Street",
      date: "2026-12-12",
      time: "12:00",
      screen: 2,
    });
  });

  test("says when a day past the bookable week goes on sale", async () => {
    expect(await getMissingShowing("broad-street-1225-2-1345", TODAY)).toEqual({
      state: "later",
      date: "2026-12-25",
      onSale: "2026-12-19",
    });
  });

  test("says where and when, for a bookable day with nothing at that time", async () => {
    expect(await getMissingShowing("broad-street-1218-2-0300", TODAY)).toEqual({
      state: "none",
      cinema: "Broad Street",
      date: "2026-12-18",
      time: "03:00",
      screen: 2,
    });
  });

  test("knows nothing of an id that names no showing", async () => {
    expect(await getMissingShowing("nope", TODAY)).toEqual({ state: "unknown" });
    expect(await getMissingShowing("broad-street-1212-2-0300", TODAY)).toEqual({ state: "unknown" });
  });
});
