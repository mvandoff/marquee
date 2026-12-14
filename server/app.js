// @ts-check
// The production server's Express app, apart from where it listens, so a test can run it over a
// build of its own. Nothing here loads React until createApp is given a build: see server.js.
//
// It does what React Router's own react-router-serve does, and one thing more. In production the app
// sits behind a proxy on the same machine that ends TLS and says so in X-Forwarded-Proto. Trusting
// that header from loopback makes a request that came over HTTPS have an https URL here. React Router
// refuses a form post whose Origin differs from the request's URL, so without it every post made over
// HTTPS would look cross-site. A request from anywhere else has its header ignored.
//
// Left out of react-router-serve's: source maps and /.well-known, since the build makes neither.

import path from "node:path";
import { createRequestHandler } from "@react-router/express";
import compression from "compression";
import express from "express";
import morgan from "morgan";

/**
 * The app over a server build. Its static files are under `root`: the build's client files in
 * build/client, and public.
 *
 * @param {import("react-router").ServerBuild} build
 * @param {{ root?: string, log?: boolean }} [options]
 */
export function createApp(build, { root = path.join(import.meta.dirname, ".."), log = true } = {}) {
  const client = path.join(root, "build/client");

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  app.use(compression());
  // The build names these files by their content, so a browser can keep them for good.
  app.use("/assets", express.static(path.join(client, "assets"), { immutable: true, maxAge: "1y", redirect: false }));
  app.use(express.static(client, { redirect: false }));
  app.use(express.static(path.join(root, "public"), { maxAge: "1h", redirect: false }));
  if (log) app.use(morgan("tiny"));
  app.all("/{*splat}", createRequestHandler({ build, mode: process.env.NODE_ENV }));
  return app;
}
