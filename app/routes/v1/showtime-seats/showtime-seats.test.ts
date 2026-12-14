// GET /v1/showtimes/:id/seats, called the way the server calls it, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { addShowtimes, claim, sellAtBoxOffice } from "~/booking/testing";
import { rooms } from "~/data/rooms";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./showtime-seats";

const MATINEE = "broad-street-1218-2-1345";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

const get = (id: string) => send(loader, "GET", `/v1/showtimes/${id}/seats`, { params: { id } });

describe("GET /v1/showtimes/:id/seats", () => {
  test("is the room's plan in brief and which seats are free and taken right now", async () => {
    await sellAtBoxOffice(MATINEE, ["A3"]);
    await claim(MATINEE, ["F7", "F8"]);
    // A hold that has run out, though nothing has marked it so yet: its seat is free.
    await claim(MATINEE, ["G1"], "Held", -1);

    const { status, body } = await get(MATINEE);

    expect(status).toBe(200);
    expect(body).toMatchObject({
      showtimeId: MATINEE,
      room: {
        size: "large",
        rows: rooms.large.rows,
        seatCount: rooms.large.seats.length,
        wheelchairSpaces: ["M5", "M14"],
        companionSeats: ["M6", "M13"],
      },
      seatsLeft: rooms.large.seats.length - 3,
      taken: ["A3", "F7", "F8"],
    });
    expect(body.available).toHaveLength(rooms.large.seats.length - 3);
    expect(body.available).toContain("G1");
    expect(body.available).not.toContain("F7");
  });

  test("is a 404 for an id no showing has", async () => {
    expect(await get("broad-street-1218-2-0300")).toMatchObject({ status: 404, body: { error: "not-found" } });
  });

  test("takes GET only", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, `/v1/showtimes/${MATINEE}/seats`, { params: { id: MATINEE } });
      expect(reply).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
      expect(reply.headers.get("Allow")).toBe("GET");
    }
  });
});
