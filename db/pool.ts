// The app's one connection pool, and transactions on it. Nothing here imports React Router.

import pg from "pg";
import { databaseUrl } from "./config";

// A showing's date and time are the cinema's own, with no zone: they come back as the app writes
// them, "2026-12-18" and "13:45", rather than as a Date in whatever zone the server keeps.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.TIME, (value) => value.slice(0, 5));

/**
 * A pool on the database a URL names. The URL carries everything, TLS included: pg reads
 * `sslmode` and `sslrootcert` from it, so `?sslmode=verify-full&sslrootcert=/path/to/ca.pem`
 * verifies the server's certificate, and its host name, against that CA.
 */
export function newPool(url = databaseUrl()): pg.Pool {
  const pool = new pg.Pool({ connectionString: url });
  // An idle connection the server drops is replaced on the next query. Unheard, its error would stop the process.
  pool.on("error", (error) => console.error(`Lost a database connection: ${error.message}`));
  return pool;
}

// One pool for the life of the process. The dev server evaluates this module afresh each time a
// server file is saved, so the pool is kept where a fresh evaluation finds it: otherwise every
// save would leave another pool, and its connections, behind.
const kept = globalThis as { marqueePool?: pg.Pool };
export const pool = (kept.marqueePool ??= newPool());

/** One connection, for the length of a transaction. */
export type Transaction = pg.PoolClient;

/**
 * Runs `work` in one transaction: committed when it returns, rolled back when it throws, and the
 * error thrown on. Every statement of the transaction goes through the connection `work` is given.
 */
export async function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  // A connection lost while it's checked out says so here, between statements or during one;
  // unheard, that would stop the process. The pool listens again once it has the connection back.
  let broken: Error | undefined;
  const onError = (error: Error) => (broken = error);
  tx.on("error", onError);
  try {
    await tx.query("BEGIN");
    const result = await work(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    // A connection that is lost, or that can't even roll back, is no use to the next caller:
    // `release` then closes it.
    if (!broken) await tx.query("ROLLBACK").catch((failure: Error) => (broken = failure));
    throw error;
  } finally {
    tx.off("error", onError);
    tx.release(broken);
  }
}
