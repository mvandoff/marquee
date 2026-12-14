import { describe, expect, test } from "bun:test";
import { rooms } from "~/data/rooms";
import { chooseSeats, leftByKind, MAX_SEATS, parseSeats, seatsIn, suggestReplacement } from "./seats";

const large = rooms.large;
const small = rooms.small;

describe("parseSeats", () => {
  test("reads the seats out of an address", () => {
    expect(parseSeats(large, "F7,F8")).toEqual(["F7", "F8"]);
  });

  test("reads lower case, and a seat named twice once", () => {
    expect(parseSeats(large, "f7,F7,f8")).toEqual(["F7", "F8"]);
  });

  test("keeps only seats the room has", () => {
    // Row A of the large room starts at seat 3, and the small room has no row M.
    expect(parseSeats(large, "A1,A3,Z9,,F7")).toEqual(["A3", "F7"]);
    expect(parseSeats(small, "M5,H3")).toEqual(["H3"]);
  });

  test("is no seats when the address names none", () => {
    expect(parseSeats(large, null)).toEqual([]);
    expect(parseSeats(large, "")).toEqual([]);
  });
});

describe("chooseSeats", () => {
  test("takes seats the room has, in the order they sit in the room", () => {
    expect(chooseSeats(large, ["F8", "F7"])).toEqual({ ok: true, seats: ["F7", "F8"] });
    expect(chooseSeats(large, ["G1", "F10", "F9"])).toEqual({ ok: true, seats: ["F9", "F10", "G1"] });
  });

  test("reads lower case and stray spaces, and a seat named twice once", () => {
    expect(chooseSeats(large, [" f7", "F7 ", "f8"])).toEqual({ ok: true, seats: ["F7", "F8"] });
  });

  test("refuses a choice of no seats", () => {
    expect(chooseSeats(large, [])).toEqual({ ok: false, why: "invalid", unknown: [] });
  });

  test("refuses the whole choice when any of it is not a seat of the room, and names what isn't", () => {
    expect(chooseSeats(large, ["F7", "Z9", "A1"])).toEqual({ ok: false, why: "invalid", unknown: ["Z9", "A1"] });
    expect(chooseSeats(small, ["M5"])).toEqual({ ok: false, why: "invalid", unknown: ["M5"] });
    expect(chooseSeats(large, [""])).toEqual({ ok: false, why: "invalid", unknown: [""] });
  });

  test(`takes ${MAX_SEATS} seats and refuses ${MAX_SEATS + 1}`, () => {
    expect(MAX_SEATS).toBe(8);
    const row = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13"];
    expect(chooseSeats(large, row.slice(0, MAX_SEATS))).toEqual({ ok: true, seats: row.slice(0, MAX_SEATS) });
    expect(chooseSeats(large, row)).toEqual({ ok: false, why: "too-many" });
  });

  test("counts a seat named twice once towards the most", () => {
    const row = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
    expect(chooseSeats(large, [...row, "F5"])).toEqual({ ok: true, seats: row });
  });
});

test("seatsIn gives seat ids as seats, in the order they sit in the room", () => {
  expect(seatsIn(large, ["F8", "A3", "F7"]).map((seat) => seat.id)).toEqual(["A3", "F7", "F8"]);
  expect(seatsIn(small, ["H3"])[0]).toMatchObject({ id: "H3", row: "H", number: 3, kind: "wheelchair" });
});

test("leftByKind counts what is free as seats, wheelchair spaces and companion seats", () => {
  expect(leftByKind(small, [])).toEqual({ seats: 74, spaces: 2, companions: 2 });
  expect(leftByKind(small, ["H3", "H4", "A2"])).toEqual({ seats: 73, spaces: 1, companions: 1 });
});

describe("suggestReplacement", () => {
  test("offers nothing when no seat was lost", () => {
    expect(suggestReplacement(large, [], ["F7", "F8"], [])).toBeNull();
  });

  test("offers the free seat beside the ones kept, when one of a row went", () => {
    expect(suggestReplacement(large, ["F8"], ["F7"], ["F8"])).toEqual({ seats: ["F6"], replaces: "lost" });
  });

  test("offers the nearest place the whole party fits, when there is no seat beside", () => {
    const replacement = suggestReplacement(large, ["F6", "F8"], ["F7"], ["F8"]);
    expect(replacement?.replaces).toBe("all");
    expect(replacement?.seats).toHaveLength(2);
    for (const seat of replacement!.seats) expect(["F6", "F8"]).not.toContain(seat);
  });
});
