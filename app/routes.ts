import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  // Every page sits in one layout below the root, whose error boundary is the error page: a miss
  // is caught there, inside the document, so the root's document never has to be rebuilt for it.
  layout("routes/site/site.tsx", [
    index("routes/home/home.tsx"),
    route("films/:slug", "routes/film/film.tsx"),
    route("showings/:id", "routes/showing/showing.tsx"),
    route("showings/:id/checkout", "routes/checkout/checkout.tsx"),
    route("tickets/:code", "routes/ticket/ticket.tsx"),
    // Any other address: a 404 the same boundary words.
    route("*", "routes/nowhere/nowhere.tsx"),
  ]),
  route("preferences", "routes/preferences/preferences.ts"),
] satisfies RouteConfig;
