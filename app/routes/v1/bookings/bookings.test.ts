// POST /v1/bookings, called the way the server calls it, against the database: holding seats, and
// above all what happens when many ask for the same seat at once.

import { beforeEach, describe, expect, test } from "bun:test";
import { HOLD_SECONDS } from "~/booking/checkout";
import { MAX_SEATS } from "~/booking/seats";
import { activeSeats, addShowtimes, claim, count, everything, sellAtBoxOffice, stored } from "~/booking/testing";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./bookings";

const MATINEE = "broad-street-1218-2-1345";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

const post = (body: unknown) => send(action, "POST", "/v1/bookings", { body });

describe("POST /v1/bookings", () => {
  test("holds the seats for ten minutes: 201, with the booking and where to find it", async () => {
    const { status, headers, body } = await post({ showtimeId: MATINEE, seats: ["F8", "f7"] });

    expect(status).toBe(201);
    expect(body).toMatchObject({ showtimeId: MATINEE, seats: ["F7", "F8"], totalCents: 2500, status: "Held" });
    expect(headers.get("Location")).toBe(`/v1/bookings/${body.bookingId}`);
    expect(body.secondsLeft).toBeGreaterThanOrEqual(HOLD_SECONDS - 1);
    expect(Date.parse(body.heldUntil)).toBeGreaterThan(Date.now());
    expect(await stored(body.bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, live: true });
  });

  test("sets no cookie: the booking's id is all a client needs", async () => {
    const { headers } = await post({ showtimeId: MATINEE, seats: ["F7"] });
    expect(headers.getSetCookie()).toEqual([]);
  });

  test("is a 409 naming the seats taken and the ones still free, and holds none of them", async () => {
    await sellAtBoxOffice(MATINEE, ["F8"]);
    await claim(MATINEE, ["F9"]);
    const before = await everything();

    const reply = await post({ showtimeId: MATINEE, seats: ["F7", "F8", "F9"] });

    expect(reply).toMatchObject({ status: 409, body: { error: "seats-taken", taken: ["F8", "F9"], kept: ["F7"] } });
    expect(reply.body.message).toEqual(expect.any(String));
    expect(await everything()).toBe(before);
  });

  test("is a 404 for a showing there isn't", async () => {
    expect(await post({ showtimeId: "broad-street-1218-2-0300", seats: ["F7"] })).toMatchObject({
      status: 404,
      body: { error: "not-found" },
    });
  });

  test("is a 400 for no seats, seats the room doesn't have, or more than one booking holds", async () => {
    expect(await post({ showtimeId: MATINEE, seats: [] })).toMatchObject({ status: 400, body: { error: "invalid-seats", unknown: [] } });
    expect(await post({ showtimeId: MATINEE, seats: ["F7", "Z99"] })).toMatchObject({
      status: 400,
      body: { error: "invalid-seats", unknown: ["Z99"] },
    });
    const many = ["F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13"];
    expect(await post({ showtimeId: MATINEE, seats: many })).toMatchObject({
      status: 400,
      body: { error: "too-many-seats", most: MAX_SEATS },
    });
    expect(await count("bookings")).toBe(0);
  });

  test("is a 400 for a body that isn't JSON, or isn't the shape asked for", async () => {
    for (const body of [
      "{not json",
      "",
      "[]",
      "null",
      { seats: ["F7"] },
      { showtimeId: 7, seats: ["F7"] },
      { showtimeId: MATINEE },
      { showtimeId: MATINEE, seats: "F7" },
      { showtimeId: MATINEE, seats: ["F7", 8] },
    ]) {
      const reply = await post(body);
      expect(reply).toMatchObject({ status: 400, body: { error: "bad-request" } });
      expect(reply.body.message).toEqual(expect.any(String));
    }
    expect(await count("bookings")).toBe(0);
  });

  test("takes POST only", async () => {
    const get = await send(loader, "GET", "/v1/bookings");
    expect(get).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
    expect(get.headers.get("Allow")).toBe("POST");
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, "/v1/bookings", { body: { showtimeId: MATINEE, seats: ["F7"] } });
      expect(reply).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
      expect(reply.headers.get("Allow")).toBe("POST");
    }
    expect(await count("bookings")).toBe(0);
  });
});

describe("POST /v1/bookings, many at the same moment", () => {
  test("one seat goes to exactly one of twenty: one 201, nineteen 409s, one hold in the database", async () => {
    const replies = await Promise.all(Array.from({ length: 20 }, () => post({ showtimeId: MATINEE, seats: ["F7"] })));

    const won = replies.filter((reply) => reply.status === 201);
    expect(won).toHaveLength(1);
    expect(replies.filter((reply) => reply.status === 409)).toHaveLength(19);
    for (const reply of replies.filter((reply) => reply.status === 409)) {
      expect(reply.body).toMatchObject({ error: "seats-taken", taken: ["F7"], kept: [] });
    }
    expect(await activeSeats(MATINEE)).toEqual({ F7: won[0].body.bookingId });
    expect(await count("bookings")).toBe(1);
  });
});
