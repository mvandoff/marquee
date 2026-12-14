// Brings the schema up to date: runs each .sql file in db/migrations that hasn't run yet, in the
// order of their names, and records it in schema_migrations.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { transaction } from "./pool";

const MIGRATIONS = fileURLToPath(new URL("./migrations/", import.meta.url));

/** Any number will do, as long as every run asks for the same one. */
const LOCK = 20261213;

/**
 * Applies the migrations not yet applied and returns their names: none when the schema is up to
 * date. The whole run is one transaction behind a lock, so a run that fails leaves nothing
 * behind, and two runs at once apply each migration once between them.
 */
export async function migrate(directory = MIGRATIONS): Promise<string[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();

  return transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [LOCK]);
    await tx.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name       text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await tx.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));
    const pending = files.filter((file) => !applied.has(file));

    for (const file of pending) {
      const sql = await readFile(join(directory, file), "utf8");
      try {
        await tx.query(sql);
      } catch (error) {
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
      }
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    }
    return pending;
  });
}
