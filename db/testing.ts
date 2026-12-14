// What a database test starts from. Both functions refuse any database whose name doesn't end in
// "_test": they ask the connection itself which one it is on before they change a thing.

import pg from "pg";
import { mustBeTestDatabase } from "./config";
import { migrate } from "./migrate";
import { pool } from "./pool";

/** The names of the tables in the test database. Throws on any other database. */
async function tables(): Promise<string[]> {
  const { rows } = await pool.query<{ name: string; tables: string[] }>(
    `SELECT current_database() AS name,
            ARRAY(SELECT tablename::text FROM pg_tables WHERE schemaname = current_schema()) AS tables`,
  );
  mustBeTestDatabase(rows[0].name);
  return rows[0].tables;
}

/** The test database with the schema in place and every table empty: where most tests start. */
export async function emptyTestDatabase(): Promise<void> {
  await tables();
  await migrate();
  const rows = (await tables()).filter((table) => table !== "schema_migrations");
  await pool.query(`TRUNCATE ${rows.map((table) => pg.escapeIdentifier(table)).join(", ")} RESTART IDENTITY`);
}

/** The test database with no tables at all, as it is before the first migration. */
export async function blankTestDatabase(): Promise<void> {
  const all = await tables();
  if (all.length > 0) await pool.query(`DROP TABLE ${all.map((table) => pg.escapeIdentifier(table)).join(", ")} CASCADE`);
}
