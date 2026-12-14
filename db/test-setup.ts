// Loaded by `bun test` before any test file (bunfig.toml), so that no test run reaches a database
// other than the tests' own. It makes the run a test run whatever NODE_ENV was, which is what
// sends every connection to the test database (config.ts), and stops the run here when that
// database's name doesn't end in "_test".

import { testDatabaseUrl } from "./config";

process.env.NODE_ENV = "test";

try {
  testDatabaseUrl();
} catch (error) {
  console.error(`No tests were run. ${(error as Error).message}`);
  process.exit(1);
}
