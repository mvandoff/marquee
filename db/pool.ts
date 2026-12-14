// The app's one connection pool, and transactions on it. Nothing here imports React Router.

import pg from "pg";
import { databaseUrl } from "./config";

// A showing's date and time are the cinema's own, with no zone: they come back as the app writes
// them, "2026-12-18" and "13:45", rather than as a Date in whatever zone the server keeps.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.TIME, (value) => value.slice(0, 5));

export const pool = new pg.Pool({ connectionString: databaseUrl() });

// An idle connection the server drops is replaced on the next query. Unheard, its error would stop the process.
pool.on("error", (error) => console.error(`Lost a database connection: ${error.message}`));

/** One connection, for the length of a transaction. */
export type Transaction = pg.PoolClient;

/**
 * Runs `work` in one transaction: committed when it returns, rolled back when it throws, and the
 * error thrown on. Every statement of the transaction goes through the connection `work` is given.
 */
export async function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  let broken: Error | undefined;
  try {
    await tx.query("BEGIN");
    const result = await work(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    // A connection that can't even roll back is no use to the next caller: `release` then closes it.
    await tx.query("ROLLBACK").catch((failure: Error) => (broken = failure));
    throw error;
  } finally {
    tx.release(broken);
  }
}
