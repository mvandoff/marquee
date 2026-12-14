// The seat picker, opened on a showing as the database has it now.

import { beforeEach, expect, test } from "bun:test";
import { rooms } from "~/data/rooms";
import { emptyTestDatabase } from "../../db/testing";
import { getSeatPicker } from "./seats.server";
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
