import type { Rating as FilmRating } from "~/data/films";
import "./rating.css";

/** A film's rating, in its box. */
export function Rating({ rating }: { rating: FilmRating }) {
  return (
    <span className="rating">
      <span className="visually-hidden">Rated </span>
      {rating}
    </span>
  );
}
