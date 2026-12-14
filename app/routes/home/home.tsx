import { Link } from "react-router";

import type { Route } from "./+types/home";
import { list, longDate, seatPrices, weekdayName } from "~/booking/format";
import { dayPath, filmPath } from "~/booking/paths";
import { readPreferences } from "~/booking/preferences";
import { resolveDate, type FilmListing, type Listings, type ShowingSummary } from "~/booking/showings";
import { getListings } from "~/booking/showings.server";
import { DayPicker } from "~/components/day-picker/day-picker";
import { FilmFacts } from "~/components/film-facts/film-facts";
import { LitScreen } from "~/components/lit-screen/lit-screen";
import { roomFloor, Showtimes } from "~/components/showtimes/showtimes";
import { TextLink } from "~/components/text-link/text-link";
import { useToday } from "~/components/use-today";
import { today } from "~/data/clock.server";
import type { Film } from "~/data/films";
import "./home.css";

export async function loader({ request }: Route.LoaderArgs) {
  const { cinema } = readPreferences(request.headers.get("Cookie"));
  const date = new URL(request.url).searchParams.get("date");
  return getListings(cinema, resolveDate(date, today()));
}

export function meta({ loaderData }: Route.MetaArgs) {
  const where = loaderData ? `Marquee ${loaderData.cinema.name}` : "Marquee Cinemas";
  return [
    { title: `Now showing at ${where}` },
    { name: "description", content: `Films and showtimes at ${where}. Choose your seats online.` },
  ];
}

/** What a seat costs at a film's showings, said once under them, where the time is chosen. */
function whatSeatsCost(showings: ShowingSummary[], prices: Listings["prices"]): string {
  return seatPrices(
    showings.map((showing) => showing.price),
    prices,
  );
}

/** Plain sentences on how the day is selling. The header already names the cinema. */
function howItsSelling({ date, days, films }: Listings): string {
  const showings = films.flatMap((listing) => listing.showings);
  const soldOut = showings.filter((showing) => showing.status === "sold-out").length;
  const nearlyFull = showings.filter((showing) => showing.status === "few").length;
  const openers = films
    .filter((listing) => listing.film.releaseDate === date)
    .map((listing) => listing.film.title);

  // On one line: the films on the bill below need no counting when two of them are opening.
  const when = days.find((day) => day.date === date)?.isToday ? "today" : `this ${weekdayName(date)}`;
  const first =
    openers.length > 0
      ? `${list(openers)} ${openers.length === 1 ? "opens" : "open"} ${when}.`
      : `${films.length} films and ${showings.length}\u00a0showings.`;
  const count = (n: number) => `${n}\u00a0${n === 1 ? "showing is" : "showings are"}`;
  if (soldOut > 0 && nearlyFull > 0) {
    return `${first} ${count(soldOut)} sold\u00a0out and ${nearlyFull}\u00a0more ${nearlyFull === 1 ? "is" : "are"} nearly full.`;
  }
  if (soldOut > 0) return `${first} ${count(soldOut)} sold out.`;
  if (nearlyFull > 0) return `${first} ${count(nearlyFull)} nearly full.`;
  return `${first} There's\u00a0room\u00a0in\u00a0every\u00a0one.`;
}

function floorStyle(floor: number, name = "--showtimes-floor") {
  return { [name]: `${floor}px` } as React.CSSProperties;
}

function FilmTitle({ film, className }: { film: Film; className: string }) {
  return (
    <h2 className={className}>
      <Link to={filmPath(film.slug)}>{film.title}</Link>
    </h2>
  );
}

/** The day's two biggest films play on the page's own screens. */
function Headliner({ listing, prices }: { listing: FilmListing; prices: Listings["prices"] }) {
  const { film, showings, nextDayWithSeats } = listing;
  return (
    <article className="home__headliner" id={film.slug}>
      <LitScreen film={film} eager />
      <div className="home__headliner-words">
        <FilmTitle film={film} className="home__headliner-title" />
        <FilmFacts film={film} />
        <p className="home__synopsis">{film.synopsis}</p>
      </div>
      <div className="home__headliner-times">
        <Showtimes showings={showings} label={`${film.title} showings`} />
        <p className="home__price">{whatSeatsCost(showings, prices)}</p>
        <NextDay film={film} date={nextDayWithSeats} />
      </div>
    </article>
  );
}

/** Under a film with sold-out showings, the way to the next day it still has seats. */
function NextDay({ film, date }: { film: Film; date: string | null }) {
  const today = useToday();
  if (!date) return null;
  return (
    <p className="home__next-day">
      Sold out at your time?{" "}
      <TextLink to={dayPath(date, today, film.slug)}>
        See {weekdayName(date)}'s showings of {film.title}
      </TextLink>
    </p>
  );
}

function Poster({ film }: { film: Film }) {
  return (
    <Link className="home__poster" to={filmPath(film.slug)} tabIndex={-1} aria-hidden="true">
      <img
        src={film.poster}
        alt=""
        width={film.posterSize.width}
        height={film.posterSize.height}
        loading="lazy"
      />
    </Link>
  );
}

function BillFilm({
  listing,
  prices,
  floor,
}: {
  listing: FilmListing;
  prices: Listings["prices"];
  /** The depth of the largest room in this film's row of the bill, so the pair line up. */
  floor: number;
}) {
  const { film, showings, nextDayWithSeats } = listing;
  return (
    <article className="home__film" id={film.slug} style={floorStyle(floor)}>
      <Poster film={film} />
      <div className="home__film-words">
        <FilmTitle film={film} className="home__film-title" />
        <FilmFacts film={film} />
        <p className="home__synopsis">{film.synopsis}</p>
      </div>
      <div className="home__film-times">
        <Showtimes showings={showings} label={`${film.title} showings`} />
        <p className="home__price">{whatSeatsCost(showings, prices)}</p>
        <NextDay film={film} date={nextDayWithSeats} />
      </div>
    </article>
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { date, days, films, opening, prices } = loaderData;
  const today = useToday();
  const headliners = films.slice(0, 2);
  const bill = films.slice(2);
  // Showtimes keep room for the largest room among those they line up with: the two films under
  // the screens together, and each row of the bill, while the bill's posters are sized to its
  // largest room of all.
  const roomsOf = (listings: FilmListing[]) => roomFloor(listings.flatMap((listing) => listing.showings));
  const rowFloor = (index: number) => roomsOf(bill.slice(index - (index % 2), index - (index % 2) + 2));

  return (
    <main className="page home" style={floorStyle(roomsOf(bill), "--bill-floor")}>
      <div className="home__top">
        <div className="home__when">
          <h1 className="home__day">
            {date === today ? `Today, ${longDate(date).split(", ")[1]}` : longDate(date)}
          </h1>
          <p className="home__brief">{howItsSelling(loaderData)}</p>
        </div>
        <DayPicker
          days={days.map((day) => ({
            date: day.date,
            isToday: day.isToday,
            to: dayPath(day.date, today),
            // What is new that day, hung from its seat whichever day is chosen.
            sign: day.openings > 0 ? `${day.openings} new ${day.openings === 1 ? "film" : "films"}` : null,
            label: `${day.isToday ? "Today, " : ""}${longDate(day.date)}${
              day.openings > 0 ? `, ${day.openings} films open` : ""
            }`,
          }))}
          date={date}
          keepScroll
        />
      </div>

      <div className="home__headliners" style={floorStyle(roomsOf(headliners))}>
        {headliners.map((listing) => (
          <Headliner key={listing.film.slug} listing={listing} prices={prices} />
        ))}
      </div>

      <section className="home__bill" aria-labelledby="home-bill">
        <h2 className="home__section" id="home-bill">
          Also showing
        </h2>
        <div className="home__bill-films">
          {bill.map((listing, index) => (
            <BillFilm key={listing.film.slug} listing={listing} prices={prices} floor={rowFloor(index)} />
          ))}
        </div>
      </section>

      {opening.length > 0 && (
        <section className="home__opening" aria-labelledby="home-opening">
          <h2 className="home__section" id="home-opening">
            Opening {longDate(opening[0].date)}
          </h2>
          <ul className="home__opening-films">
            {opening.map(({ film, date: opens, showings, soldOut }) => (
              <li key={film.slug} className="home__opening-film">
                <Poster film={film} />
                <div className="home__film-words">
                  <FilmTitle film={film} className="home__film-title" />
                  <FilmFacts film={film} />
                  <p className="home__synopsis">{film.synopsis}</p>
                  <p className="home__opening-count">
                    {showings} {showings === 1 ? "showing" : "showings"} on {weekdayName(opens)}.
                    {soldOut > 0 &&
                      ` ${soldOut} ${soldOut === 1 ? "is" : "are"} already sold out.`}
                  </p>
                  <p className="home__opening-link">
                    <TextLink to={dayPath(opens, today, film.slug)}>
                      See {weekdayName(opens)}'s showings of {film.title}
                    </TextLink>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
