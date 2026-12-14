// The seat picker, and which seats are free, read from a showing as the database has it now.

import { beforeEach, describe, expect, test } from "bun:test";
import { rooms } from "~/data/rooms";
import { emptyTestDatabase } from "../../db/testing";
import { getSeatAvailability, getSeatPicker } from "./seats.server";
import { addShowtimes, claim, sellAtBoxOffice } from "./testing";

const MATINEE = "broad-street-1218-2-1345";
const LATER = "broad-street-1218-2-1700";
const none = { seats: null, justTaken: null };

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE, LATER);
});

test("opens on the showing with the seats that are sold or held marked taken", async () => {
  await sellAtBoxOffice(MATINEE, ["A3"]);
  await claim(MATINEE, ["F7", "F8"]);
  await claim(MATINEE, ["G1"], "Held", -1);

  const picker = await getSeatPicker(MATINEE, none);

  expect(picker).toMatchObject({
    showing: { id: MATINEE, taken: ["A3", "F7", "F8"], seatsLeft: 207, status: "open" },
    picked: [],
    justTaken: [],
    replacement: null,
    elsewhere: null,
  });
});

test("keeps the seats the address chose that are still free, and drops the ones that have gone", async () => {
  await claim(MATINEE, ["F8"]);
  const picker = await getSeatPicker(MATINEE, { seats: "F7,F8,F9", justTaken: null });
  expect(picker?.picked).toEqual(["F7", "F9"]);
});

test("names the seats a refused hold lost, and offers somewhere to sit instead", async () => {
  await claim(MATINEE, ["F8"]);
  const picker = await getSeatPicker(MATINEE, { seats: "F7", justTaken: "F8" });
  expect(picker).toMatchObject({ picked: ["F7"], justTaken: ["F8"], replacement: { seats: ["F6"], replaces: "lost" } });
});

test("on a sold-out showing, says where else the film has seats", async () => {
  await sellAtBoxOffice(MATINEE, rooms.large.seats.map((seat) => seat.id));
  const picker = await getSeatPicker(MATINEE, { seats: "F7", justTaken: "F8" });
  expect(picker).toMatchObject({
    showing: { seatsLeft: 0, status: "sold-out" },
    picked: [],
    justTaken: [],
    elsewhere: { date: "2026-12-18" },
  });
  expect(picker?.elsewhere?.showings.map((showing) => showing.id)).toEqual([LATER]);
});

test("is null for a showing there isn't", async () => {
  expect(await getSeatPicker("broad-street-1218-2-0300", none)).toBeNull();
});

// The hold this browser already has at the showing, which the cookie names: its seats are the
// customer's own, never someone else's.
test("opens with the customer's own hold as their chosen seats, not as taken ones", async () => {
  await sellAtBoxOffice(MATINEE, ["A3"]);
  const own = await claim(MATINEE, ["F7", "F8"]);

  const picker = await getSeatPicker(MATINEE, none, own);

  expect(picker).toMatchObject({
    showing: { taken: ["A3"], seatsLeft: 209 },
    picked: ["F7", "F8"],
    justTaken: [],
  });
});

test("keeps the seats the address chose over the ones held, which are free to this customer all the same", async () => {
  const own = await claim(MATINEE, ["F7", "F8"]);
  await claim(MATINEE, ["F10"]);

  const picker = await getSeatPicker(MATINEE, { seats: "F8,F9,F10", justTaken: null }, own);

  expect(picker).toMatchObject({ showing: { taken: ["F10"] }, picked: ["F8", "F9"] });
});

test("never shows the customer's own seats as taken by someone else, whatever the address says", async () => {
  const own = await claim(MATINEE, ["F7", "F8"]);
  await claim(MATINEE, ["F9"]);

  const picker = await getSeatPicker(MATINEE, { seats: null, justTaken: "F8,F9" }, own);

  expect(picker).toMatchObject({ showing: { taken: ["F9"] }, picked: ["F7", "F8"], justTaken: ["F9"] });
});

test("counts only a hold with time left, at this showing, as the customer's own", async () => {
  const ranOut = await claim(MATINEE, ["F7"], "Expired", -1);
  const other = await claim(MATINEE, ["F7"]);
  const elsewhere = await claim(LATER, ["G1"]);
  const cancelled = await claim(MATINEE, ["G2"], "Cancelled");

  for (const id of [ranOut, elsewhere, cancelled, "nope", "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b", null]) {
    expect(await getSeatPicker(MATINEE, none, id)).toMatchObject({ showing: { taken: ["F7"] }, picked: [] });
  }
  expect(await getSeatPicker(MATINEE, none, other)).toMatchObject({ showing: { taken: [] }, picked: ["F7"] });
});

describe("getSeatAvailability", () => {
  test("is the room and which of its seats are free and which are taken right now", async () => {
    await sellAtBoxOffice(MATINEE, ["A3"]);
    await claim(MATINEE, ["F7", "F8"]);
    await claim(MATINEE, ["G1"], "Held", -1);
    await claim(MATINEE, ["G2"], "Cancelled");

    const availability = await getSeatAvailability(MATINEE);

    expect(availability?.showing.id).toBe(MATINEE);
    expect(availability?.room).toBe(rooms.large);
    expect(availability?.taken).toEqual(["A3", "F7", "F8"]);
    expect(availability?.available).toHaveLength(rooms.large.seats.length - 3);
    expect(availability?.available).toContain("G1");
    expect(availability?.available).toContain("G2");
    expect(availability?.available).not.toContain("F7");
  });

  test("gives every seat of the room once, free or taken, in the room's order", async () => {
    await claim(MATINEE, ["M5", "A3"]);
    const availability = await getSeatAvailability(MATINEE);
    const all = rooms.large.seats.map((seat) => seat.id);
    expect(availability?.taken).toEqual(["A3", "M5"]);
    expect(availability?.available).toEqual(all.filter((seat) => seat !== "A3" && seat !== "M5"));
  });

  test("is null for a showing there isn't", async () => {
    expect(await getSeatAvailability("broad-street-1218-2-0300")).toBeNull();
  });
});
