import { clockTime, endTime, longDate } from "~/booking/format";
import type { Showing } from "~/booking/showings";
import { FilmFacts } from "~/components/film-facts/film-facts";
import "./showing-facts.css";

/** Trailers and adverts run for about this long before the film. */
export const TRAILERS = 20;

/** Which showing this is: the film, when it starts and where to go. The head of every order. */
export function ShowingFacts({ showing }: { showing: Showing }) {
  const { film, cinema } = showing;
  return (
    <div className="showing-facts">
      <img
        className="showing-facts__poster"
        src={film.poster}
        alt=""
        width={film.posterSize.width}
        height={film.posterSize.height}
      />
      <div className="showing-facts__film">
        <h2 className="showing-facts__title">{film.title}</h2>
        <FilmFacts film={film} genres={false} />
      </div>
      <dl className="showing-facts__details">
        <div>
          <dt>When</dt>
          <dd>
            <span className="showing-facts__time">{clockTime(showing.time)}</span>
            {longDate(showing.date)}
            <span className="showing-facts__aside">
              Ends about {endTime(showing.time, film.runtimeMinutes + TRAILERS)}
            </span>
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>
            Screen {showing.screen}
            <span className="showing-facts__aside">
              {cinema.name}, {cinema.town}
            </span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
