// What the schema itself refuses, whatever the code above it does: a seat sold twice first of all.

import { beforeEach, describe, expect, test } from "bun:test";
import { pool } from "./pool";
import { emptyTestDatabase } from "./testing";

const MATINEE = "broad-street-1218-2-1345";
const EVENING = "broad-street-1218-2-2015";

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";

beforeEach(async () => {
  await emptyTestDatabase();
  for (const [id, time] of [
    [MATINEE, "13:45"],
    [EVENING, "20:15"],
  ]) {
    await pool.query(
      `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
       VALUES ($1, 'broad-street', 'dune-part-three', '2026-12-18', $2, 2, 'large', 1250)`,
      [id, time],
    );
  }
});

/** A booking holding nothing yet, and its id. */
async function hold(showtime = MATINEE): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO bookings (showtime_id, status, held_until)
     VALUES ($1, 'Held', now() + interval '10 minutes') RETURNING id`,
    [showtime],
  );
  return rows[0].id;
}

/** A booking's claim on one seat. */
function claim(booking: string | null, seat: string, status = "Held", showtime = MATINEE) {
  return pool.query(
    `INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status, held_until)
     VALUES ($1, $2, $3, $4, now() + interval '10 minutes')`,
    [showtime, seat, booking, status],
  );
}

function setSeat(booking: string, status: string) {
  return pool.query("UPDATE showtime_seats SET status = $2 WHERE booking_id = $1", [booking, status]);
}

async function claims(seat: string, showtime = MATINEE): Promise<string[]> {
  const { rows } = await pool.query<{ status: string }>(
    "SELECT status FROM showtime_seats WHERE showtime_id = $1 AND seat_id = $2 ORDER BY id",
    [showtime, seat],
  );
  return rows.map((row) => row.status);
}

const taken = { code: UNIQUE_VIOLATION, constraint: "showtime_seats_one_active" };

describe("one seat of one showing", () => {
  test("cannot be held twice", async () => {
    await claim(await hold(), "F7");
    await expect(claim(await hold(), "F7")).rejects.toMatchObject(taken);
    expect(await claims("F7")).toEqual(["Held"]);
  });

  test("cannot be held once it is confirmed, or confirmed twice", async () => {
    await claim(await hold(), "F7", "Confirmed");
    await expect(claim(await hold(), "F7", "Held")).rejects.toMatchObject(taken);
    await expect(claim(await hold(), "F7", "Confirmed")).rejects.toMatchObject(taken);
    expect(await claims("F7")).toEqual(["Confirmed"]);
  });

  test("cannot be confirmed while someone else holds it", async () => {
    await claim(await hold(), "F7", "Held");
    await expect(claim(await hold(), "F7", "Confirmed")).rejects.toMatchObject(taken);
  });

  test("cannot be claimed twice by the same booking either", async () => {
    const booking = await hold();
    await claim(booking, "F7");
    await expect(claim(booking, "F7")).rejects.toMatchObject(taken);
  });

  test("can be held again once the hold on it has expired", async () => {
    const first = await hold();
    await claim(first, "F7");
    await setSeat(first, "Expired");
    await claim(await hold(), "F7");
    expect(await claims("F7")).toEqual(["Expired", "Held"]);
  });

  test("can be held again once the hold on it has been cancelled", async () => {
    const first = await hold();
    await claim(first, "F7");
    await setSeat(first, "Cancelled");
    await claim(await hold(), "F7");
    expect(await claims("F7")).toEqual(["Cancelled", "Held"]);
  });

  test("keeps any number of past holds beside the one that stands", async () => {
    for (const ending of ["Expired", "Cancelled", "Expired"]) {
      const booking = await hold();
      await claim(booking, "F7");
      await setSeat(booking, ending);
    }
    await claim(await hold(), "F7", "Confirmed");
    expect(await claims("F7")).toEqual(["Expired", "Cancelled", "Expired", "Confirmed"]);
  });

  test("cannot come back to life while someone else has it", async () => {
    const first = await hold();
    await claim(first, "F7");
    await setSeat(first, "Expired");
    await claim(await hold(), "F7");
    await expect(setSeat(first, "Held")).rejects.toMatchObject(taken);
    await expect(setSeat(first, "Confirmed")).rejects.toMatchObject(taken);
  });

  test("goes to exactly one of many buyers who ask at the same moment", async () => {
    const buyers = await Promise.all(Array.from({ length: 12 }, () => hold()));
    const results = await Promise.allSettled(buyers.map((booking) => claim(booking, "F7")));

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toMatchObject(taken);
    }
    expect(await claims("F7")).toEqual(["Held"]);
  });

  test("is no obstacle to the seat beside it, or to the same seat in another showing", async () => {
    await claim(await hold(), "F7");
    await claim(await hold(), "F8");
    await claim(await hold(EVENING), "F7", "Held", EVENING);
    expect(await claims("F7")).toEqual(["Held"]);
    expect(await claims("F8")).toEqual(["Held"]);
    expect(await claims("F7", EVENING)).toEqual(["Held"]);
  });
});

describe("a seat's claim", () => {
  test("is one of the four states", async () => {
    await expect(claim(await hold(), "F7", "Sold")).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(claim(await hold(), "F7", "held")).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  test("belongs to a showing that exists", async () => {
    await expect(claim(null, "F7", "Confirmed", "broad-street-1218-9-0000")).rejects.toMatchObject({
      code: FOREIGN_KEY_VIOLATION,
    });
  });

  test("belongs to a booking for the same showing", async () => {
    const evening = await hold(EVENING);
    await expect(claim(evening, "F7", "Held", MATINEE)).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  test("with no booking is a seat sold at the box office: confirmed, never held", async () => {
    await claim(null, "F7", "Confirmed");
    await expect(claim(null, "F8", "Held")).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(claim(await hold(), "F7")).rejects.toMatchObject(taken);
  });

  test("says until when, while it is held", async () => {
    const booking = await hold();
    await expect(
      pool.query(
        "INSERT INTO showtime_seats (showtime_id, seat_id, booking_id, status) VALUES ($1, 'F7', $2, 'Held')",
        [MATINEE, booking],
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });
});

describe("a booking", () => {
  const confirmed = `INSERT INTO bookings (showtime_id, code, status, name, email, paid_cents, card_ending, booked_at)
    VALUES ($1, $2, 'Confirmed', 'Alex Morgan', 'alex.morgan@example.com', 2500, '4242', now())`;

  test("is one of the four states", async () => {
    await expect(
      pool.query("INSERT INTO bookings (showtime_id, status) VALUES ($1, 'Pending')", [MATINEE]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  test("is for a showing that exists", async () => {
    await expect(hold("broad-street-1218-9-0000")).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  test("needs no code while it is held, and any number of holds can lack one", async () => {
    await hold();
    await hold();
    const { rows } = await pool.query("SELECT code FROM bookings");
    expect(rows).toEqual([{ code: null }, { code: null }]);
  });

  test("says until when, while it is held", async () => {
    await expect(
      pool.query("INSERT INTO bookings (showtime_id, status) VALUES ($1, 'Held')", [MATINEE]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  test("has a code no other booking has", async () => {
    await pool.query(confirmed, [MATINEE, "MQ7F-3K92"]);
    await expect(pool.query(confirmed, [EVENING, "MQ7F-3K92"])).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });

  test("cannot be confirmed without its code and what was paid", async () => {
    const booking = await hold();
    await expect(
      pool.query("UPDATE bookings SET status = 'Confirmed' WHERE id = $1", [booking]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(
      pool.query("UPDATE bookings SET status = 'Confirmed', code = 'MQ7F-3K92' WHERE id = $1", [booking]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });

    await pool.query(
      `UPDATE bookings SET status = 'Confirmed', code = 'MQ7F-3K92', name = 'Alex Morgan',
              email = 'alex.morgan@example.com', paid_cents = 2500, card_ending = '4242', booked_at = now()
        WHERE id = $1`,
      [booking],
    );
    const { rows } = await pool.query("SELECT status, code FROM bookings WHERE id = $1", [booking]);
    expect(rows).toEqual([{ status: "Confirmed", code: "MQ7F-3K92" }]);
  });
});

describe("a showing", () => {
  test("is the only one on its screen at its time", async () => {
    await expect(
      pool.query(
        `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
         VALUES ('another-id', 'broad-street', 'hexed', '2026-12-18', '13:45', 2, 'large', 1250)`,
      ),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });
});
