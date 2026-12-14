// Creates the app's database and the tests' database on the Postgres server their URLs name,
// leaving alone any that already exist.

import pg from "pg";
import { databaseName, databaseUrl, testDatabaseUrl } from "./config";

/** Returns the names of the databases it created: none when both were already there. */
export async function createDatabases(urls = [databaseUrl(), testDatabaseUrl()]): Promise<string[]> {
  const created: string[] = [];
  for (const url of urls) {
    const name = databaseName(url);
    // A database can only be created from inside another: every server has one called postgres.
    const server = new URL(url);
    server.pathname = "/postgres";
    const client = new pg.Client({ connectionString: server.href });
    await client.connect();
    try {
      const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
      if (existing.rowCount === 0) {
        await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
        created.push(name);
      }
    } finally {
      await client.end();
    }
  }
  return created;
}
