import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";

export default [
  // Every page sits in one layout below the root, whose error boundary is the error page: a miss
  // is caught there, inside the document, so the root's document never has to be rebuilt for it.
  layout("routes/site/site.tsx", [
    index("routes/home/home.tsx"),
    route("films/:slug", "routes/film/film.tsx"),
    route("showings/:id", "routes/showing/showing.tsx"),
    route("checkout/:bookingId", "routes/checkout/checkout.tsx"),
    route("tickets/:code", "routes/ticket/ticket.tsx"),
    // Any other address: a 404 the same boundary words.
    route("*", "routes/nowhere/nowhere.tsx"),
  ]),
  route("preferences", "routes/preferences/preferences.ts"),
  // The JSON API: the booking service for programs rather than people. Resource routes, outside
  // the site's layout, each answering in JSON, errors and unknown addresses included.
  ...prefix("v1", [
    route("showtimes/:id", "routes/v1/showtime/showtime.ts"),
    route("showtimes/:id/seats", "routes/v1/showtime-seats/showtime-seats.ts"),
    route("bookings", "routes/v1/bookings/bookings.ts"),
    route("bookings/:id", "routes/v1/booking/booking.ts"),
    route("bookings/:id/confirm", "routes/v1/booking-confirm/booking-confirm.ts"),
    route("bookings/:id/cancel", "routes/v1/booking-cancel/booking-cancel.ts"),
    route("*", "routes/v1/nowhere/nowhere.ts"),
  ]),
] satisfies RouteConfig;
