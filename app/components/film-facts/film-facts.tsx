import { runtime } from "~/booking/format";
import { Rating } from "~/components/rating/rating";
import type { Film } from "~/data/films";
import "./film-facts.css";

/** What a customer checks before choosing a film: its rating, how long it runs, what kind of film it is. */
export function FilmFacts({ film, genres = true }: { film: Film; genres?: boolean }) {
  return (
    <ul className="film-facts">
      <li>
        <Rating rating={film.rating} />
      </li>
      <li>{runtime(film.runtimeMinutes)}</li>
      {genres && <li>{film.genres.join(", ")}</li>}
    </ul>
  );
}
