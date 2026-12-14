// Starts the database over: drops every table in it, builds the schema again and seeds it.

import pg from "pg";
import { migrate } from "./migrate";
import { pool } from "./pool";
import { seed, type Seeded } from "./seed";

export async function reset(): Promise<{ dropped: string[]; migrations: string[]; seeded: Seeded }> {
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename",
  );
  const dropped = rows.map((row) => row.tablename);
  if (dropped.length > 0) {
    await pool.query(`DROP TABLE ${dropped.map((table) => pg.escapeIdentifier(table)).join(", ")} CASCADE`);
  }
  return { dropped, migrations: await migrate(), seeded: await seed() };
}
