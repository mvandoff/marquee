// Loaded by `bun test` before any test file (bunfig.toml), so that no test run reaches a database
// other than the tests' own. It makes the run a test run whatever NODE_ENV was, which is what
// sends every connection to the test database (config.ts), and stops the run here when that
// database's name doesn't end in "_test". It also pins today to Sunday 13 December 2026, the day
// the tests were written for, whatever the real date (app/data/clock.server.ts).

import { testDatabaseUrl } from "./config";

process.env.NODE_ENV = "test";
process.env.MARQUEE_TODAY = "2026-12-13";

try {
  testDatabaseUrl();
} catch (error) {
  console.error(`No tests were run. ${(error as Error).message}`);
  process.exit(1);
}
