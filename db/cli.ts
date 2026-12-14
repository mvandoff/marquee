// The db: scripts in package.json: `bun db/cli.ts create | migrate | seed | reset`.

import { databaseName, databaseUrl } from "./config";
import { createDatabases } from "./create";
import { migrate } from "./migrate";
import { pool } from "./pool";
import { reset } from "./reset";
import { seed, type Seeded } from "./seed";

const database = databaseName(databaseUrl());
const number = (n: number) => n.toLocaleString("en-US");

function saySeeded({ showtimes, bookings, seats }: Seeded) {
  console.log(
    `${database}: seeded ${number(showtimes)} showings, ${number(bookings)} bookings and ${number(seats)} sold seats.`,
  );
}

function sayMigrated(applied: string[]) {
  if (applied.length === 0) console.log(`${database}: the schema is up to date, nothing to apply.`);
  for (const name of applied) console.log(`${database}: applied ${name}.`);
}

const commands: Record<string, () => Promise<void>> = {
  async create() {
    const created = await createDatabases();
    console.log(created.length > 0 ? `Created ${created.join(" and ")}.` : "Both databases already exist.");
  },
  async migrate() {
    sayMigrated(await migrate());
  },
  async seed() {
    saySeeded(await seed());
  },
  async reset() {
    const { dropped, migrations, seeded } = await reset();
    console.log(`${database}: dropped ${dropped.length > 0 ? dropped.join(", ") : "nothing: there were no tables"}.`);
    sayMigrated(migrations);
    saySeeded(seeded);
  },
};

type Failure = { code?: string; message?: string; errors?: Failure[] };

/** What went wrong, as a sentence. */
function failure(error: unknown): string {
  const { code, message, errors } = error as Failure;
  // A refused connection has no message, and with more than one address to try it comes wrapped in an AggregateError.
  if (code === "ECONNREFUSED" || errors?.some((each) => each.code === "ECONNREFUSED")) {
    const url = new URL(databaseUrl());
    return `couldn't reach Postgres at ${url.hostname}:${url.port || "5432"}. Is it running?`;
  }
  // 3D000: there is no such database yet.
  const hint = code === "3D000" ? " Run `bun run db:create` first." : "";
  return `${message}.${hint}`;
}

const command = commands[process.argv[2] ?? ""];
if (!command) {
  console.error(`Usage: bun db/cli.ts ${Object.keys(commands).join(" | ")}`);
  process.exit(1);
}

const started = performance.now();
try {
  await command();
  console.log(`Done in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
} catch (error) {
  console.error(`${database}: ${failure(error)}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
