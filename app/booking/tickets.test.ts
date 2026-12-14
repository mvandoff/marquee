import { describe, expect, test } from "bun:test";
import { rooms } from "~/data/rooms";
import { seatsIn } from "./seats";
import { newTicketCode, tidyCode, wayIn } from "./tickets";

describe("tidyCode", () => {
  test("leaves a code as it is stored alone", () => {
    expect(tidyCode("MQ7F-3K92")).toBe("MQ7F-3K92");
  });

  test("reads a code however it was typed", () => {
    expect(tidyCode("mq7f 3k92")).toBe("MQ7F-3K92");
    expect(tidyCode(" mq7f3k92 ")).toBe("MQ7F-3K92");
    expect(tidyCode("MQ7F–3K92")).toBe("MQ7F-3K92");
  });

  test("hyphenates only what is as long as a code", () => {
    expect(tidyCode("nope")).toBe("NOPE");
    expect(tidyCode("MQ7F-3K921")).toBe("MQ7F3K921");
    expect(tidyCode("")).toBe("");
  });
});

describe("newTicketCode", () => {
  const codes = Array.from({ length: 2000 }, () => newTicketCode());

  test("looks like MQ7F-3K92: MQ, two characters, a hyphen and four more", () => {
    for (const code of codes) expect(code).toMatch(/^MQ[A-Z0-9]{2}-[A-Z0-9]{4}$/);
  });

  test("is already as it is stored", () => {
    for (const code of codes) expect(tidyCode(code)).toBe(code);
  });

  test("never uses a character that reads as another: no 0 or O, no 1 or I", () => {
    for (const code of codes) expect(code.slice(2)).not.toMatch(/[01OI]/);
  });

  test("is a different code nearly every time", () => {
    // 2,000 draws from over a billion codes: a repeat or two would be chance, hundreds a fault.
    expect(new Set(codes).size).toBeGreaterThan(1990);
  });

  test("uses every character it can, in every place", () => {
    for (const place of [2, 3, 5, 6, 7, 8]) {
      expect(new Set(codes.map((code) => code[place])).size).toBe(32);
    }
  });
});

describe("wayIn", () => {
  const way = (size: keyof typeof rooms, ids: string[]) => wayIn(rooms[size], seatsIn(rooms[size], ids));

  test("leads to the aisle nearest the seats, and counts them in from it", () => {
    expect(way("large", ["F7", "F8"])).toEqual({
      aisle: 0,
      row: 5,
      door: "Way in on the left",
      directions: "Take the left aisle to row F. F7 and F8 are the third and fourth seats in from the aisle.",
    });
  });

  test("uses the right-hand door for seats on the right, and names the seat on the aisle", () => {
    expect(way("large", ["F15"])).toEqual({
      aisle: 1,
      row: 5,
      door: "Way in on the right",
      directions: "Take the right aisle to row F. F15 is on the aisle.",
    });
  });

  test("counts from the aisle outwards, whichever way the seat numbers run", () => {
    expect(way("medium", ["C1", "C2", "C3"]).directions).toBe(
      "Take the left aisle to row C. C3 is on the aisle, with C2 and C1 beside it.",
    );
    expect(way("small", ["D5"]).directions).toBe("Take the left aisle to row D. D5 is the third seat in from the aisle.");
  });

  test("says when the row is the front one, or the back one by the door", () => {
    expect(way("large", ["A3"]).directions).toBe(
      "Take the left aisle to row A, the front row. A3 is the second seat in from the aisle.",
    );
    expect(way("small", ["H3", "H4"])).toEqual({
      aisle: 0,
      row: 7,
      door: "Way in on the left",
      directions: "Row H is the back row, just inside the door. H3 is on the aisle, with H4 beside it.",
    });
  });

  test("names the rows and no more, for seats in more than one", () => {
    expect(way("large", ["F7", "G7"])).toEqual({
      aisle: 0,
      row: 5,
      door: "Way in on the left",
      directions: "Take the left aisle to rows F and G.",
    });
  });
});
