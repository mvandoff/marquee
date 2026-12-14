// Any other address under /v1: a 404 in the API's own words, not the site's page.

import { expect, test } from "bun:test";
import { send } from "../testing";
import { action, loader } from "./nowhere";

test("is a 404 in the API's error shape, whatever the method", async () => {
  expect(await send(loader, "GET", "/v1/films", { params: { "*": "films" } })).toMatchObject({
    status: 404,
    body: { error: "not-found", message: expect.any(String) },
  });
  for (const method of ["POST", "PATCH", "DELETE"]) {
    expect(await send(action, method, "/v1/bookings/x/y", { params: { "*": "bookings/x/y" } })).toMatchObject({ status: 404 });
  }
});
