import { beforeEach, expect, test } from "bun:test";
import { pool, transaction } from "./pool";
import { emptyTestDatabase } from "./testing";

beforeEach(emptyTestDatabase);

const showtime = `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
  VALUES ($1, 'broad-street', 'dune-part-three', '2026-12-18', '13:45', 2, 'large', 1250)`;

async function showtimeIds(): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM showtimes ORDER BY id");
  return rows.map((row) => row.id);
}

test("the tests are connected to a database whose name ends in _test", async () => {
  const { rows } = await pool.query<{ name: string }>("SELECT current_database() AS name");
  expect(rows[0].name).toEndWith("_test");
});

test("a transaction that returns is committed, and hands back what it returned", async () => {
  const result = await transaction(async (tx) => {
    await tx.query(showtime, ["broad-street-1218-2-1345"]);
    return "done";
  });
  expect(result).toBe("done");
  expect(await showtimeIds()).toEqual(["broad-street-1218-2-1345"]);
});

test("a transaction that throws is rolled back whole, and the error comes out as it was", async () => {
  const failure = new Error("the card was declined");
  const attempt = transaction(async (tx) => {
    await tx.query(showtime, ["broad-street-1218-2-1345"]);
    throw failure;
  });
  await expect(attempt).rejects.toBe(failure);
  expect(await showtimeIds()).toEqual([]);
});

test("a statement the database refuses rolls the transaction back too", async () => {
  const attempt = transaction(async (tx) => {
    await tx.query(showtime, ["broad-street-1218-2-1345"]);
    await tx.query(showtime, ["broad-street-1218-2-1345"]);
  });
  await expect(attempt).rejects.toMatchObject({ code: "23505" });
  expect(await showtimeIds()).toEqual([]);
});

test("a connection goes back to the pool after either ending", async () => {
  await transaction(async () => {});
  await transaction(async () => Promise.reject(new Error("no"))).catch(() => {});
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("a date and a time come back as the app writes them, not as a Date", async () => {
  await pool.query(showtime, ["broad-street-1218-2-1345"]);
  const { rows } = await pool.query("SELECT date, time FROM showtimes");
  expect(rows).toEqual([{ date: "2026-12-18", time: "13:45" }]);
});
