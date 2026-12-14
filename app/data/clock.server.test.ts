// Which day is today: the date at the cinemas, or MARQUEE_TODAY, while its week is all seeded days,
// and the pinned Sunday on any other date.

import { afterEach, describe, expect, test } from "bun:test";
import { PINNED_TODAY, todayFor } from "./calendar";
import { today } from "./clock.server";

const given = process.env.MARQUEE_TODAY;

afterEach(() => {
  process.env.MARQUEE_TODAY = given;
});

describe("todayFor", () => {
  test("is the date given while its week is all seeded days: 13 to 16 December", () => {
    for (const date of ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]) expect(todayFor(date)).toBe(date);
  });

  test("is the pinned Sunday on any other date", () => {
    expect(PINNED_TODAY).toBe("2026-12-13");
    for (const date of ["2026-12-12", "2026-12-17", "2026-12-22", "2027-01-20", "2025-12-15"]) {
      expect(todayFor(date)).toBe(PINNED_TODAY);
    }
  });

  test("is the pinned Sunday for anything that isn't a date", () => {
    for (const date of ["", "tuesday", "2026-12-15T10:00", "2026-13-01"]) expect(todayFor(date)).toBe(PINNED_TODAY);
  });
});

describe("today", () => {
  test("is MARQUEE_TODAY when that is set, whatever the clock says", () => {
    process.env.MARQUEE_TODAY = "2026-12-15";
    expect(today(new Date("2027-06-01T12:00:00Z"))).toBe("2026-12-15");
    process.env.MARQUEE_TODAY = "2026-12-17";
    expect(today(new Date("2026-12-15T12:00:00Z"))).toBe(PINNED_TODAY);
  });

  test("without it, is the date in New York, not the server's own zone", () => {
    delete process.env.MARQUEE_TODAY;
    // 04:30 UTC on the 15th is still 23:30 on the 14th in New York.
    expect(today(new Date("2026-12-15T04:30:00Z"))).toBe("2026-12-14");
    expect(today(new Date("2026-12-15T05:30:00Z"))).toBe("2026-12-15");
    expect(today(new Date("2026-12-17T15:00:00Z"))).toBe(PINNED_TODAY);
    expect(today(new Date("2027-01-20T15:00:00Z"))).toBe(PINNED_TODAY);
  });
});
