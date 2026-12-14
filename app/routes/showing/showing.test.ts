// The seat picker's loader and action, called the way the server calls them, against the database.

import { beforeEach, describe, expect, test } from "bun:test";
import { createHold } from "~/booking/checkout.server";
import { activeSeats, addShowtimes, claim, count, everything, sellAtBoxOffice, stored } from "~/booking/testing";
import { rooms } from "~/data/rooms";
import { emptyTestDatabase } from "../../../db/testing";
import { call, cookiesFrom, type Answer } from "../testing";
import { action, headers, loader } from "./showing";

const MATINEE = "broad-street-1218-2-1345";
const EVENING = "broad-street-1218-2-2015";
const PICKER = `/showings/${MATINEE}`;

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE, EVENING);
});

const open = (path = PICKER, cookie?: string) => call(loader, path, { params: { id: MATINEE }, cookie });
const post = (seats: string, cookie?: string) => call(action, PICKER, { params: { id: MATINEE }, form: { seats }, cookie });

/** The booking a redirect to checkout leads to. */
function bookingOf(answer: Answer): string {
  const id = /^\/checkout\/([0-9a-f-]{36})$/.exec(answer.location ?? "")?.[1];
  if (!id) throw new Error(`Expected a redirect to checkout, got ${answer.status} to ${answer.location}.`);
  return id;
}

describe("continuing to checkout", () => {
  test("holds the seats and goes to checkout on the booking that holds them", async () => {
    const answer = await post("F7,F8");

    expect(answer.status).toBe(302);
    const bookingId = bookingOf(answer);
    expect(await stored(bookingId)).toMatchObject({ booking: "Held", seats: { F7: "Held", F8: "Held" }, live: true });
    expect(await activeSeats(MATINEE)).toEqual({ F7: bookingId, F8: bookingId });
  });

  test("tells the browser the hold is its own, in a cookie for this showing", async () => {
    const answer = await post("F7,F8");
    expect(answer.cookies).toEqual([`hold-${MATINEE}=${bookingOf(answer)}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax`]);
  });

  test("makes that cookie Secure when the browser came over HTTPS, and only then", async () => {
    const overHttps = await call(action, PICKER, { params: { id: MATINEE }, form: { seats: "F7" }, https: true });
    expect(overHttps.cookies).toEqual([`hold-${MATINEE}=${bookingOf(overHttps)}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);

    // The header alone is anyone's to send: only the server, trusting the proxy, makes a request https.
    const forged = await call(action, PICKER, {
      params: { id: EVENING },
      form: { seats: "F7" },
      headers: { "X-Forwarded-Proto": "https" },
    });
    expect(forged.cookies[0]).not.toContain("Secure");
  });

  test("goes back to the picker when someone else has a seat, naming it, and holds nothing", async () => {
    await claim(MATINEE, ["F8"]);
    const before = await everything();

    const answer = await post("F7,F8,F9");

    expect(answer).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F9&taken=F8`, cookies: [] });
    expect(await everything()).toBe(before);
  });

  test("goes back to the picker's sold-out page when every seat has gone", async () => {
    await sellAtBoxOffice(MATINEE, rooms.large.seats.map((seat) => seat.id));

    const answer = await post("F7,F8");

    expect(answer).toMatchObject({ status: 302, location: `${PICKER}?taken=F7,F8` });
    const picker = await open(answer.location!);
    expect(picker.data).toMatchObject({ showing: { status: "sold-out" }, picked: [], justTaken: [] });
  });

  test("goes back to the picker, holding nothing, when the seats posted are no choice a booking can hold", async () => {
    // No seat at all, a seat the room doesn't have, and more than one booking holds: none of them
    // can come from the page, only from a request made by hand.
    expect(await post("")).toMatchObject({ status: 302, location: PICKER });
    expect(await post("F7,Z99")).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,Z99` });
    expect(await post("F5,F6,F7,F8,F9,F10,F11,F12,F13")).toMatchObject({
      status: 302,
      location: `${PICKER}?seats=F5,F6,F7,F8,F9,F10,F11,F12,F13`,
    });
    expect(await call(action, PICKER, { params: { id: MATINEE }, form: {} })).toMatchObject({ status: 302, location: PICKER });
    expect(await count("bookings")).toBe(0);

    // The picker opens on what it can keep of such a choice.
    expect((await open(`${PICKER}?seats=F7,Z99`)).data.picked).toEqual(["F7"]);
    expect((await open(`${PICKER}?seats=F5,F6,F7,F8,F9,F10,F11,F12,F13`)).data.picked).toHaveLength(8);
  });

  test("is a 404 for a showing there isn't, worded as the picker's own", async () => {
    const answer = await call(action, "/showings/broad-street-1218-2-0300", {
      params: { id: "broad-street-1218-2-0300" },
      form: { seats: "F7" },
    });
    expect(answer).toMatchObject({ status: 404, data: { kind: "showing", state: "none" } });
    expect(await count("bookings")).toBe(0);
  });
});

describe("a customer who already holds seats at the showing", () => {
  test("finds them chosen, not taken, when they come back to the picker", async () => {
    await claim(MATINEE, ["A3"]);
    const held = await post("F7,F8");

    const picker = await open(PICKER, cookiesFrom(held));

    expect(picker.data).toMatchObject({ showing: { taken: ["A3"] }, picked: ["F7", "F8"], justTaken: [] });
    // To anyone else they are taken.
    expect((await open()).data).toMatchObject({ showing: { taken: ["A3", "F7", "F8"] }, picked: [] });
  });

  test("moves to other seats in one go: the new ones held, the old hold given up", async () => {
    const first = await post("F7,F8");

    const second = await post("F8,F9", cookiesFrom(first));

    expect(await stored(bookingOf(first))).toMatchObject({ booking: "Cancelled" });
    expect(await activeSeats(MATINEE)).toEqual({ F8: bookingOf(second), F9: bookingOf(second) });
    expect(second.cookies[0]).toStartWith(`hold-${MATINEE}=${bookingOf(second)};`);
  });

  test("can press Continue again for the same seats and is never refused them", async () => {
    const first = await post("F7,F8");
    const second = await post("F7,F8", cookiesFrom(first));
    const third = await post("F7,F8", cookiesFrom(second));

    expect(await activeSeats(MATINEE)).toEqual({ F7: bookingOf(third), F8: bookingOf(third) });
    expect(await count("bookings")).toBe(3);
  });

  test("keeps the seats they hold when the ones they ask for instead are refused", async () => {
    const first = await post("F7,F8");
    await claim(MATINEE, ["F9"]);

    const second = await post("F7,F8,F9", cookiesFrom(first));

    expect(second).toMatchObject({ status: 302, location: `${PICKER}?seats=F7,F8&taken=F9` });
    expect(await stored(bookingOf(first))).toMatchObject({ booking: "Held", live: true });
    const picker = await open(second.location!, cookiesFrom(first));
    expect(picker.data).toMatchObject({ showing: { taken: ["F9"] }, picked: ["F7", "F8"], justTaken: ["F9"] });
  });

  test("holds seats at another showing without giving these up", async () => {
    const first = await post("F7,F8");
    const evening = await createHold(EVENING, ["F7"]);
    if (evening.state !== "held") throw new Error(evening.state);

    // Each showing has a cookie of its own: the evening's says nothing here.
    const picker = await open(PICKER, `${cookiesFrom(first)}; hold-${EVENING}=${evening.bookingId}`);

    expect(picker.data).toMatchObject({ picked: ["F7", "F8"] });
    expect(await stored(evening.bookingId)).toMatchObject({ booking: "Held", live: true });
  });

  test("is a stranger again with a cookie that names no hold of theirs here", async () => {
    await claim(MATINEE, ["F7"]);
    const elsewhere = await claim(EVENING, ["G1"]);
    for (const cookie of [`hold-${MATINEE}=nope`, `hold-${MATINEE}=${elsewhere}`, `hold-${MATINEE}=%`]) {
      expect((await open(PICKER, cookie)).data).toMatchObject({ showing: { taken: ["F7"] }, picked: [] });
      expect(await post("F7", cookie)).toMatchObject({ status: 302, location: `${PICKER}?taken=F7` });
    }
  });
});

test("the picker is never kept by a shared cache: it shows this browser's own hold", () => {
  expect(new Headers(headers()).get("Cache-Control")).toBe("private, no-store");
});
