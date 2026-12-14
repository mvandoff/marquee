// Where the database is: Postgres on this machine, unless the environment says otherwise. Nothing
// here needs a .env, so a fresh checkout runs as it is.

type Env = Record<string, string | undefined>;

/**
 * The database the code connects to. Under a test runner (`bun test` sets NODE_ENV to "test") it
 * is the tests' database, whatever DATABASE_URL says; otherwise it is the app's.
 */
export function databaseUrl(env: Env = process.env): string {
  if (env.NODE_ENV === "test") return testDatabaseUrl(env);
  return env.DATABASE_URL || "postgres://localhost:5432/marquee";
}

/**
 * The database the tests use, and empty as they go. Its name has to end in "_test", and it is
 * never read from DATABASE_URL, so a test run cannot be pointed at the app's own data.
 * Throws when the name ends in anything else.
 */
export function testDatabaseUrl(env: Env = process.env): string {
  const url = env.TEST_DATABASE_URL || "postgres://localhost:5432/marquee_test";
  mustBeTestDatabase(databaseName(url));
  return url;
}

/** The database a URL names: "marquee" in "postgres://localhost:5432/marquee". */
export function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

/** Throws unless the name is a test database's. */
export function mustBeTestDatabase(name: string): void {
  if (!name.endsWith("_test")) {
    throw new Error(`"${name}" is not a test database: tests only run against one whose name ends in "_test".`);
  }
}
