import { beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { newPool, pool, transaction, type Transaction } from "./pool";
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

test("evaluated again, as the dev server does each time a server file is saved, the module gives the same pool", async () => {
  // A query string makes it a module not yet loaded, so it is evaluated afresh.
  const again: typeof import("./pool") = await import(`./pool.ts?${"again"}`);
  expect(again.pool).toBe(pool);
  expect(pool.listenerCount("error")).toBe(1);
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
  expect(pool.totalCount).toBeGreaterThan(0);
  expect(pool.idleCount).toBe(pool.totalCount);
});

/** The server process behind a transaction's connection. */
async function backend(tx: Transaction): Promise<number> {
  const { rows } = await tx.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
  return rows[0].pid;
}

/** Ends a connection's server process from another connection, as a restart or an administrator would. */
async function terminate(pid: number): Promise<void> {
  await pool.query("SELECT pg_terminate_backend($1, 5000)", [pid]);
}

/** Runs `attempt`, and gives back the connections the pool let go of while it ran. */
async function removedDuring(attempt: () => Promise<unknown>): Promise<pg.PoolClient[]> {
  const removed: pg.PoolClient[] = [];
  const onRemove = (client: pg.PoolClient) => removed.push(client);
  pool.on("remove", onRemove);
  try {
    await attempt();
  } finally {
    pool.off("remove", onRemove);
  }
  return removed;
}

test("a connection lost in the middle of a statement fails the transaction, and the pool lets it go", async () => {
  let lost: Transaction | undefined;
  const removed = await removedDuring(async () => {
    const attempt = transaction(async (tx) => {
      lost = tx;
      const pid = await backend(tx);
      const endOnceRunning = async () => {
        const running = "SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND state = 'active' AND query = 'SELECT pg_sleep(30)'";
        while ((await pool.query(running, [pid])).rows.length === 0) await Bun.sleep(10);
        await terminate(pid);
      };
      await Promise.all([tx.query("SELECT pg_sleep(30)"), endOnceRunning()]);
    });
    await expect(attempt).rejects.toThrow();
  });
  expect(removed).toContain(lost!);
  expect((await pool.query("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);
});

test("a connection lost between statements fails the transaction, and the pool lets it go", async () => {
  let lost: Transaction | undefined;
  const removed = await removedDuring(async () => {
    const attempt = transaction(async (tx) => {
      lost = tx;
      const ended = new Promise((resolve) => tx.once("end", resolve));
      await terminate(await backend(tx));
      // The connection has closed while the transaction held it and sent nothing on it.
      await ended;
      await tx.query("SELECT 1");
    });
    await expect(attempt).rejects.toThrow();
  });
  expect(removed).toContain(lost!);
  expect((await pool.query("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);
});

test("a date and a time come back as the app writes them, not as a Date", async () => {
  await pool.query(showtime, ["broad-street-1218-2-1345"]);
  const { rows } = await pool.query("SELECT date, time FROM showtimes");
  expect(rows).toEqual([{ date: "2026-12-18", time: "13:45" }]);
});

describe("a pool on a database that requires TLS, as a hosted one does", () => {
  // Stands in for a CA bundle, such as Amazon RDS's global-bundle.pem: pg only reads the file here.
  const CA = "-----BEGIN CERTIFICATE-----\nnot a real certificate\n-----END CERTIFICATE-----\n";
  const HOST = "marquee.abc123.us-east-1.rds.amazonaws.com";

  /** The TLS options of the connections a pool on `url` opens. Nothing connects. */
  function tlsOf(url: string) {
    const tlsPool = newPool(url);
    // The pool makes each connection a Client from its options, as here.
    const client = new pg.Client(tlsPool.options);
    void tlsPool.end();
    return { host: client.host, database: client.database, ssl: client.ssl as unknown };
  }

  test("verifies the server against the CA the URL names, from the URL alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "marquee-ca-"));
    try {
      const bundle = join(dir, "global-bundle.pem");
      writeFileSync(bundle, CA);

      // Only the CA: TLS's own checks stay on, the certificate's chain and that it names the host.
      // No rejectUnauthorized: false, and no checkServerIdentity of pg's own to skip the name.
      expect(tlsOf(`postgres://marquee:secret@${HOST}:5432/marquee?sslmode=verify-full&sslrootcert=${bundle}`)).toEqual({
        host: HOST,
        database: "marquee",
        ssl: { ca: CA },
      });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("fails a query, rather than connect unverified, when the CA file the URL names isn't there", async () => {
    // Pointed at the local server, which would take the connection without TLS: it never gets the chance.
    const missing = newPool("postgres://localhost:5432/marquee?sslmode=verify-full&sslrootcert=/nowhere/global-bundle.pem");
    try {
      // pg throws before it returns a promise: in the app's async code that is a rejection all the same.
      await expect((async () => missing.query("SELECT 1"))()).rejects.toThrow(/ENOENT/);
    } finally {
      await missing.end();
    }
  });

  test("is plain, with no TLS, for a URL that asks for none, as on localhost", () => {
    expect(tlsOf("postgres://localhost:5432/marquee").ssl).toBe(false);
  });
});
