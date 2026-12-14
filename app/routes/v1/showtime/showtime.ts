// GET /v1/showtimes/:id: one showing, as a program needs it. Which seats are free is /seats.

import type { Route } from "./+types/showtime";
import { getShowing } from "~/booking/showings.server";
import { answer, json, methodNotAllowed, notFound } from "../api";

export function loader({ params }: Route.LoaderArgs) {
  return answer(async () => {
    const showing = await getShowing(params.id);
    if (!showing) return notFound("No showing that can be booked has that id.");
    const { cinema, film } = showing;
    return json({
      id: showing.id,
      cinema: { slug: cinema.slug, name: cinema.name, town: cinema.town },
      film: { slug: film.slug, title: film.title, rating: film.rating, runtimeMinutes: film.runtimeMinutes },
      date: showing.date,
      time: showing.time,
      screen: showing.screen,
      room: showing.room,
      priceCents: showing.price,
    });
  });
}

export function action() {
  return methodNotAllowed("GET");
}
