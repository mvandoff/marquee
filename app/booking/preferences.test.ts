import { describe, expect, test } from "bun:test";
import { overHttps, preferenceCookie } from "./preferences";

describe("overHttps", () => {
  test("is true for a request with an https URL, as the server gives one that came through the proxy", () => {
    expect(overHttps(new Request("https://marquee.example/"))).toBe(true);
  });

  test("is false over plain HTTP, as on localhost, whatever headers the request claims", () => {
    expect(overHttps(new Request("http://localhost:3000/"))).toBe(false);
    expect(overHttps(new Request("http://localhost:3000/", { headers: { "X-Forwarded-Proto": "https" } }))).toBe(false);
  });
});

describe("preferenceCookie", () => {
  test("keeps a preference for a year, Secure only when asked for", () => {
    expect(preferenceCookie("theme", "dark")).toBe("theme=dark; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(preferenceCookie("cinema", "broad-street", { secure: true })).toBe(
      "cinema=broad-street; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
  });
});
