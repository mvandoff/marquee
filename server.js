// @ts-check
// The production server: serves what `bun run build` makes, on Node. `bun run start` runs it, or
// `node server.js`. PORT (3000 when unset) and HOST (every interface when unset) say where it
// listens. The app itself, and why it trusts the proxy in front of it, is server/app.js.

import path from "node:path";
import url from "node:url";

process.env.NODE_ENV ??= "production";
// React picks its development or production build by NODE_ENV when it first loads, so whatever
// loads React comes after.
const { createApp } = await import("./server/app.js");
const buildPath = path.join(import.meta.dirname, "build/server/index.js");
/** @type {import("react-router").ServerBuild} */
const build = await import(url.pathToFileURL(buildPath).href);
const app = createApp(build);

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST;
/** Express hands a failure to listen, such as the port being taken, to this too. @param {Error} [error] */
const onListen = (error) => {
  if (error) throw error;
  console.log(`Marquee is serving at http://${host ?? "localhost"}:${port}`);
};
const server = host ? app.listen(port, host, onListen) : app.listen(port, onListen);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => server.close((error) => error && console.error(error)));
}
