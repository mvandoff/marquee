import { describe, expect, test } from "bun:test";
import { databaseName, databaseUrl, mustBeTestDatabase, testDatabaseUrl } from "./config";

describe("databaseUrl", () => {
  test("is Postgres on this machine when the environment names none", () => {
    expect(databaseUrl({})).toBe("postgres://localhost:5432/marquee");
    expect(databaseUrl({ DATABASE_URL: "" })).toBe("postgres://localhost:5432/marquee");
  });

  test("is the environment's when it names one", () => {
    expect(databaseUrl({ DATABASE_URL: "postgres://db.internal/bookings" })).toBe("postgres://db.internal/bookings");
  });

  test("is the test database under a test runner, whatever DATABASE_URL says", () => {
    expect(databaseUrl({ NODE_ENV: "test" })).toBe("postgres://localhost:5432/marquee_test");
    expect(databaseUrl({ NODE_ENV: "test", DATABASE_URL: "postgres://localhost:5432/marquee" })).toBe(
      "postgres://localhost:5432/marquee_test",
    );
    expect(databaseUrl({ NODE_ENV: "test", TEST_DATABASE_URL: "postgres://db.internal/bookings_test" })).toBe(
      "postgres://db.internal/bookings_test",
    );
  });

  test("under a test runner, refuses a database whose name doesn't end in _test", () => {
    expect(() => databaseUrl({ NODE_ENV: "test", TEST_DATABASE_URL: "postgres://localhost:5432/marquee" })).toThrow(/_test/);
  });

  test("is the test database for this test run", () => {
    expect(databaseUrl()).toBe(testDatabaseUrl());
  });
});

describe("testDatabaseUrl", () => {
  test("is marquee_test on this machine when the environment names none", () => {
    expect(testDatabaseUrl({})).toBe("postgres://localhost:5432/marquee_test");
  });

  test("is the environment's when its database's name ends in _test", () => {
    expect(testDatabaseUrl({ TEST_DATABASE_URL: "postgres://ci:secret@db/bookings_test?sslmode=require" })).toBe(
      "postgres://ci:secret@db/bookings_test?sslmode=require",
    );
  });

  test("refuses a database whose name doesn't end in _test", () => {
    expect(() => testDatabaseUrl({ TEST_DATABASE_URL: "postgres://localhost:5432/marquee" })).toThrow(/_test/);
    expect(() => testDatabaseUrl({ TEST_DATABASE_URL: "postgres://localhost:5432/marquee_test_copy" })).toThrow(/_test/);
    expect(() => testDatabaseUrl({ TEST_DATABASE_URL: "postgres://localhost:5432/" })).toThrow(/_test/);
  });

  test("never falls back to DATABASE_URL", () => {
    expect(testDatabaseUrl({ DATABASE_URL: "postgres://localhost:5432/marquee" })).toBe(
      "postgres://localhost:5432/marquee_test",
    );
  });
});

test("databaseName reads the name out of a URL", () => {
  expect(databaseName("postgres://localhost:5432/marquee")).toBe("marquee");
  expect(databaseName("postgres://matt:pw@db.internal/marquee_test?sslmode=require")).toBe("marquee_test");
  expect(databaseName("postgres://localhost/my%20db")).toBe("my db");
});

test("mustBeTestDatabase lets only a name ending in _test through", () => {
  expect(() => mustBeTestDatabase("marquee_test")).not.toThrow();
  expect(() => mustBeTestDatabase("marquee")).toThrow(/"marquee"/);
  expect(() => mustBeTestDatabase("test_marquee")).toThrow();
});
