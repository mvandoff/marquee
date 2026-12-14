// What the API's routes share: the one shape of an error, whatever went wrong.

import { expect, spyOn, test } from "bun:test";
import { answer, fail } from "./api";

test("answers with a Response the work throws, as it is", async () => {
  const response = await answer(async () => {
    throw fail(400, "bad-request", "The body is not JSON.");
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "bad-request", message: "The body is not JSON." });
});

test("answers anything else thrown with a 500 in the same shape, and logs it", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await answer(async () => {
      throw new Error("The database went away.");
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "server-error", message: expect.any(String) });
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
  }
});
