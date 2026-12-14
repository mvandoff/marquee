// The production server: serves what `bun run build` makes, on Node. `bun run start` runs it, or
// `node server.js`. PORT (3000 when unset) and HOST (every interface when unset) say where it listens.
//
// It does what React Router's own react-router-serve does, and one thing more. In production the app
// sits behind a proxy on the same machine that ends TLS and says so in X-Forwarded-Proto. Trusting
// that header from loopback makes a request that came over HTTPS have an https URL here. React Router
// refuses a form post whose Origin differs from the request's URL, so without it every post made over
// HTTPS would look cross-site. A request from anywhere else has its header ignored.

import path from "node:path";
import compression from "compression";
import express from "express";
import morgan from "morgan";

process.env.NODE_ENV ??= "production";
// React picks its development or production build by NODE_ENV when it first loads, so whatever
// loads React comes after.
const { createRequestHandler } = await import("@react-router/express");
const build = await import("./build/server/index.js");
const client = path.join(import.meta.dirname, "build/client");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", "loopback");
app.use(compression());
// The build names these files by their content, so a browser can keep them for good.
app.use("/assets", express.static(path.join(client, "assets"), { immutable: true, maxAge: "1y", redirect: false }));
app.use(express.static(client, { redirect: false }));
app.use(express.static(path.join(import.meta.dirname, "public"), { maxAge: "1h", redirect: false }));
app.use(morgan("tiny"));
app.all("/{*splat}", createRequestHandler({ build, mode: process.env.NODE_ENV }));

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST;
// Express hands a failure to listen, such as the port being taken, to this too.
const onListen = (error) => {
  if (error) throw error;
  console.log(`Marquee is serving at http://${host ?? "localhost"}:${port}`);
};
const server = host ? app.listen(port, host, onListen) : app.listen(port, onListen);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => server.close((error) => error && console.error(error)));
}
