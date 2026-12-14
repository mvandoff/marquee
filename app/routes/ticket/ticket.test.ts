import { expect, test } from "bun:test";
import { headers } from "./ticket";

test("a ticket is never kept by a shared cache: it carries the customer's name, email and card", () => {
  expect(new Headers(headers()).get("Cache-Control")).toBe("private, no-store");
});
