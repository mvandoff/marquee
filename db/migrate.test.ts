import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "./migrate";
import { pool } from "./pool";
import { blankTestDatabase } from "./testing";

beforeEach(blankTestDatabase);
// Leave the schema in place for whichever test file runs next.
afterAll(async () => {
  await blankTestDatabase();
  await migrate();
});

const shipped = (await readdir(new URL("./migrations/", import.meta.url))).filter((file) => file.endsWith(".sql")).sort();

/** Every table, column, constraint and index, as text: two databases with the same schema give the same. */
async function schema(): Promise<string> {
  const columns = await pool.query(
    `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema = current_schema()
      ORDER BY table_name, ordinal_position`,
  );
  const constraints = await pool.query(
    `SELECT conrelid::regclass::text AS on_table, conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
      ORDER BY 1, 2`,
  );
  const indexes = await pool.query(
    `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema() ORDER BY 1, 2`,
  );
  return JSON.stringify([columns.rows, constraints.rows, indexes.rows]);
}

async function tables(): Promise<string[]> {
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename",
  );
  return rows.map((row) => row.tablename);
}

async function recorded(): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
  return rows.map((row) => row.name);
}

test("there is a migration to run", () => {
  expect(shipped.length).toBeGreaterThan(0);
});

test("on an empty database, migrate builds the schema and records every migration it ran", async () => {
  expect(await tables()).toEqual([]);

  expect(await migrate()).toEqual(shipped);

  expect(await tables()).toEqual(["bookings", "schema_migrations", "showtime_seats", "showtimes"]);
  expect(await recorded()).toEqual(shipped);
});

test("run again, migrate applies nothing and leaves the schema and its record as they were", async () => {
  await migrate();
  const before = await schema();
  const { rows: stamps } = await pool.query("SELECT name, applied_at FROM schema_migrations ORDER BY name");

  expect(await migrate()).toEqual([]);
  expect(await migrate()).toEqual([]);

  expect(await schema()).toBe(before);
  expect((await pool.query("SELECT name, applied_at FROM schema_migrations ORDER BY name")).rows).toEqual(stamps);
});

test("run again, migrate keeps the rows already there", async () => {
  await migrate();
  await pool.query(
    `INSERT INTO showtimes (id, cinema_id, film_slug, date, time, screen, room, price_cents)
     VALUES ('broad-street-1218-2-1345', 'broad-street', 'dune-part-three', '2026-12-18', '13:45', 2, 'large', 1250)`,
  );
  await migrate();
  expect((await pool.query("SELECT id FROM showtimes")).rows).toEqual([{ id: "broad-street-1218-2-1345" }]);
});

test("two runs at once apply each migration once between them", async () => {
  const [first, second] = await Promise.all([migrate(), migrate()]);
  expect([...first, ...second].sort()).toEqual(shipped);
  expect(await recorded()).toEqual(shipped);
});

test("migrations run in the order of their names, and a later run applies only the new ones", async () => {
  const directory = await mkdtemp(join(tmpdir(), "marquee-migrations-"));
  try {
    await writeFile(join(directory, "0002_add_colour.sql"), "ALTER TABLE things ADD COLUMN colour text;");
    await writeFile(join(directory, "0001_things.sql"), "CREATE TABLE things (id integer PRIMARY KEY);");
    await writeFile(join(directory, "notes.txt"), "not a migration");
    expect(await migrate(directory)).toEqual(["0001_things.sql", "0002_add_colour.sql"]);

    await writeFile(join(directory, "0003_add_size.sql"), "ALTER TABLE things ADD COLUMN size text;");
    expect(await migrate(directory)).toEqual(["0003_add_size.sql"]);
    expect(await recorded()).toEqual(["0001_things.sql", "0002_add_colour.sql", "0003_add_size.sql"]);
  } finally {
    await rm(directory, { recursive: true });
  }
});

test("a migration that fails is named, and the run it failed in leaves nothing behind", async () => {
  const directory = await mkdtemp(join(tmpdir(), "marquee-migrations-"));
  try {
    await writeFile(join(directory, "0001_things.sql"), "CREATE TABLE things (id integer PRIMARY KEY);");
    await writeFile(join(directory, "0002_broken.sql"), "CREATE TABLE more_things (id integer PRIMARY KEY); ALTER TABLE nowhere ADD COLUMN x text;");
    await expect(migrate(directory)).rejects.toThrow(/0002_broken\.sql/);
    expect(await tables()).toEqual([]);

    await writeFile(join(directory, "0002_broken.sql"), "CREATE TABLE more_things (id integer PRIMARY KEY);");
    expect(await migrate(directory)).toEqual(["0001_things.sql", "0002_broken.sql"]);
    expect(await tables()).toEqual(["more_things", "schema_migrations", "things"]);
  } finally {
    await rm(directory, { recursive: true });
  }
});
