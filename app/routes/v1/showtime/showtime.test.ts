// GET /v1/showtimes/:id, called the way the server calls it, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { addShowtimes, claim } from "~/booking/testing";
import { emptyTestDatabase } from "../../../../db/testing";
import { send } from "../testing";
import { action, loader } from "./showtime";

const MATINEE = "broad-street-1218-2-1345";

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

const get = (id: string) => send(loader, "GET", `/v1/showtimes/${id}`, { params: { id } });

describe("GET /v1/showtimes/:id", () => {
  test("is the showing: cinema, film, day and time, screen, room and price", async () => {
    const { status, body } = await get(MATINEE);

    expect(status).toBe(200);
    expect(body).toEqual({
      id: MATINEE,
      cinema: { slug: "broad-street", name: "Broad Street", town: expect.any(String) },
      film: { slug: "dune-part-three", title: "Dune: Part Three", rating: expect.any(String), runtimeMinutes: expect.any(Number) },
      date: "2026-12-18",
      time: "13:45",
      screen: 2,
      room: "large",
      priceCents: 1250,
    });
  });

  test("says nothing about which seats are free", async () => {
    await claim(MATINEE, ["F7"]);
    const { body } = await get(MATINEE);
    expect(Object.keys(body)).not.toContain("taken");
    expect(Object.keys(body)).not.toContain("seatsLeft");
  });

  test("is a 404 for an id no showing has", async () => {
    expect(await get("broad-street-1218-2-0300")).toMatchObject({ status: 404, body: { error: "not-found" } });
    expect(await get("nope")).toMatchObject({ status: 404, body: { error: "not-found" } });
  });

  test("takes GET only", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const reply = await send(action, method, `/v1/showtimes/${MATINEE}`, { params: { id: MATINEE } });
      expect(reply).toMatchObject({ status: 405, body: { error: "method-not-allowed" } });
      expect(reply.headers.get("Allow")).toBe("GET");
    }
  });
});
