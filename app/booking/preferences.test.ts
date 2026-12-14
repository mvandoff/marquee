import { describe, expect, test } from "bun:test";
import { overHttps, preferenceCookie } from "./preferences";

describe("overHttps", () => {
  const request = (url: string, headers?: Record<string, string>) => new Request(url, { headers });

  test("is true when the proxy in front of the app says the browser came over HTTPS", () => {
    expect(overHttps(request("http://localhost:3000/", { "X-Forwarded-Proto": "https" }))).toBe(true);
    expect(overHttps(request("http://localhost:3000/", { "X-Forwarded-Proto": "HTTPS" }))).toBe(true);
    // Through more than one proxy, the first scheme is the browser's.
    expect(overHttps(request("http://localhost:3000/", { "X-Forwarded-Proto": "https, http" }))).toBe(true);
  });

  test("is true when the request itself is HTTPS", () => {
    expect(overHttps(request("https://marquee.example/"))).toBe(true);
  });

  test("is false over plain HTTP, as on localhost with no proxy", () => {
    expect(overHttps(request("http://localhost:3000/"))).toBe(false);
    expect(overHttps(request("http://localhost:3000/", { "X-Forwarded-Proto": "http" }))).toBe(false);
    expect(overHttps(request("http://localhost:3000/", { "X-Forwarded-Proto": "http, https" }))).toBe(false);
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
