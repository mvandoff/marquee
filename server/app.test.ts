// The production server's app, run over a build of the seat picker alone, against the test database,
// and asked the way the proxy in front of it asks: over loopback, with the browser's Host and Origin.

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ServerBuild } from "react-router";
import { activeSeats, addShowtimes } from "~/booking/testing";
import * as showing from "~/routes/showing/showing";
import { emptyTestDatabase } from "../db/testing";
import { createApp } from "./app.js";

const MATINEE = "broad-street-1218-2-1345";
const SITE = "marquee.example";

// Only what React Router's request handler reads to answer a single-fetch post to the picker.
const build = {
  routes: {
    root: { id: "root", path: "", module: { default: () => null } },
    "routes/showing/showing": { id: "routes/showing/showing", parentId: "root", path: "showings/:id", module: showing },
  },
  assets: {
    entry: { module: "/entry.js", imports: [] },
    routes: {
      root: { id: "root", path: "", module: "/root.js", hasAction: false, hasLoader: false },
      "routes/showing/showing": {
        id: "routes/showing/showing",
        parentId: "root",
        path: "showings/:id",
        module: "/showing.js",
        hasAction: true,
        hasLoader: true,
      },
    },
    url: "/manifest.js",
    version: "test",
  },
  entry: { module: { default: () => new Response(null, { status: 500 }) } },
  future: {},
  basename: "/",
  publicPath: "/",
  assetsBuildDirectory: "build/client",
  isSpaMode: false,
  ssr: true,
  prerender: [],
  routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
} as unknown as ServerBuild;

let server: Server;
let port: number;

beforeAll(async () => {
  server = createApp(build, { log: false }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  await emptyTestDatabase();
  await addShowtimes(MATINEE);
});

/** Posts seats to the picker as a browser at https://marquee.example would, from loopback. */
function post(seats: string, headers: Record<string, string>): Promise<{ status: number; cookies: string[] }> {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams({ seats }).toString();
    const sent = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: `/showings/${MATINEE}.data`,
        headers: { Host: SITE, Origin: `https://${SITE}`, "Content-Type": "application/x-www-form-urlencoded", ...headers },
      },
      (answer) => {
        answer.resume();
        answer.on("end", () => resolve({ status: answer.statusCode ?? 0, cookies: answer.headers["set-cookie"] ?? [] }));
      },
    );
    sent.on("error", reject);
    sent.end(body);
  });
}

describe("a form post that came over HTTPS through the proxy", () => {
  test("is the site's own when the proxy says so from loopback: the seats are held, in a Secure cookie", async () => {
    const answer = await post("F7", { "X-Forwarded-Proto": "https" });

    expect(answer.status).toBe(202);
    const [bookingId] = Object.values(await activeSeats(MATINEE));
    expect(bookingId).toBeDefined();
    expect(answer.cookies).toEqual([`hold-${MATINEE}=${bookingId}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);
  });

  test("is refused as cross-site without the proxy's word, its https Origin not the request's own, and holds nothing", async () => {
    const answer = await post("F7", {});

    expect(answer.status).toBe(400);
    expect(answer.cookies).toEqual([]);
    expect(await activeSeats(MATINEE)).toEqual({});
  });
});
