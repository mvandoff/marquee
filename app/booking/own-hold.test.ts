import { describe, expect, test } from "bun:test";
import { defaultCinema } from "~/data/cinemas";
import { films } from "~/data/films";
import { HOLD_SECONDS, type HoldResult } from "./checkout";
import { afterHold, ownHoldCookie, readOwnHold } from "./own-hold";
import type { Showing } from "./showings";

const MATINEE = "broad-street-1218-2-1345";
const EVENING = "broad-street-1218-2-2015";
const BOOKING = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";
const OTHER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

describe("the cookie that says which hold is this browser's", () => {
  test("names the booking for as long as a hold can last, out of reach of scripts", () => {
    expect(ownHoldCookie(MATINEE, BOOKING)).toBe(
      `hold-${MATINEE}=${BOOKING}; Path=/; Max-Age=${HOLD_SECONDS}; HttpOnly; SameSite=Lax`,
    );
  });

  test("is Secure only when asked for, as it is over HTTPS", () => {
    expect(ownHoldCookie(MATINEE, BOOKING, { secure: true })).toBe(
      `hold-${MATINEE}=${BOOKING}; Path=/; Max-Age=${HOLD_SECONDS}; HttpOnly; SameSite=Lax; Secure`,
    );
    expect(ownHoldCookie(MATINEE, BOOKING, { secure: false })).not.toContain("Secure");
  });

  test("is read back for the showing it was set for", () => {
    const sent = [ownHoldCookie(MATINEE, BOOKING), ownHoldCookie(EVENING, OTHER)].map((cookie) => cookie.split(";")[0]);
    const header = `theme=dark; ${sent.join("; ")}; cinema=broad-street`;
    expect(readOwnHold(header, MATINEE)).toBe(BOOKING);
    expect(readOwnHold(header, EVENING)).toBe(OTHER);
  });

  test("is nothing for a showing with no cookie, no cookies at all, or a value that is no booking's id", () => {
    expect(readOwnHold(`hold-${EVENING}=${BOOKING}`, MATINEE)).toBeNull();
    expect(readOwnHold(null, MATINEE)).toBeNull();
    expect(readOwnHold("", MATINEE)).toBeNull();
    expect(readOwnHold(`hold-${MATINEE}=nope`, MATINEE)).toBeNull();
    // A value no cookie of the site's could have: read as no cookie, not thrown on.
    expect(readOwnHold(`hold-${MATINEE}=%; theme=dark`, MATINEE)).toBeNull();
  });
});

describe("afterHold", () => {
  const showing = {
    id: MATINEE,
    cinema: defaultCinema,
    film: films[0],
    date: "2026-12-18",
    time: "13:45",
    screen: 2,
    room: "large",
    price: 1250,
    taken: [],
    seatCount: 210,
    seatsLeft: 210,
    status: "open",
  } satisfies Showing;

  test("goes to checkout on the booking that holds the seats, and remembers it as this browser's", () => {
    const held: HoldResult = {
      state: "held",
      bookingId: BOOKING,
      order: { showing, seats: [], total: 0 },
      heldUntil: "2026-12-13T12:00:00.000Z",
      secondsLeft: HOLD_SECONDS,
    };
    expect(afterHold(held)).toEqual({
      path: `/checkout/${BOOKING}`,
      headers: { "Set-Cookie": ownHoldCookie(MATINEE, BOOKING) },
    });
    expect(afterHold(held, { secure: true }).headers).toEqual({
      "Set-Cookie": ownHoldCookie(MATINEE, BOOKING, { secure: true }),
    });
  });

  test("goes back to the seat picker when seats were refused, with the ones that went named", () => {
    expect(afterHold({ state: "refused", showing, kept: ["F7"], taken: ["F8", "F9"] })).toEqual({
      path: `/showings/${MATINEE}?seats=F7&taken=F8,F9`,
      headers: {},
    });
  });

  test("goes back to the seat picker with what was asked for when that was no choice a booking can hold", () => {
    expect(afterHold({ state: "invalid", showing, unknown: ["Z9"] }, { asked: ["F7", "Z9"] })).toEqual({
      path: `/showings/${MATINEE}?seats=F7,Z9`,
      headers: {},
    });
    expect(afterHold({ state: "too-many", showing, most: 8 }, { asked: ["F1", "F2"] })).toEqual({
      path: `/showings/${MATINEE}?seats=F1,F2`,
      headers: {},
    });
    expect(afterHold({ state: "invalid", showing, unknown: [] })).toEqual({ path: `/showings/${MATINEE}`, headers: {} });
  });
});
