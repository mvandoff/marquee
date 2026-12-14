import { useEffect, useState } from "react";
import { data, useLocation } from "react-router";

import type { Route } from "./+types/film";
import { list, longDate, monthDay, seatPrices, weekdayName } from "~/booking/format";
import { getFilmMiss } from "~/booking/missing.server";
import { readPreferences } from "~/booking/preferences";
import type { FilmDay, FilmPage, ShowingSummary } from "~/booking/showings";
import { getFilmPage } from "~/booking/showings.server";
import { DayPicker } from "~/components/day-picker/day-picker";
import { FilmFacts } from "~/components/film-facts/film-facts";
import { LitScreen } from "~/components/lit-screen/lit-screen";
import { roomFloor, Showtimes } from "~/components/showtimes/showtimes";
import { BackLink, TextLink } from "~/components/text-link/text-link";
import "./film.css";

export async function loader({ params, request }: Route.LoaderArgs) {
  const { cinema } = readPreferences(request.headers.get("Cookie"));
  const page = await getFilmPage(cinema, params.slug);
  if (!page) throw data(await getFilmMiss(cinema, params.slug), { status: 404 });
  return page;
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: "Marquee Cinemas" }];
  const { film, cinema } = loaderData;
  return [
    { title: `${film.title} at Marquee ${cinema.name}` },
    {
      name: "description",
      content: `${film.title}: showtimes this week at Marquee ${cinema.name}. Choose your seats online.`,
    },
  ];
}

/** A day as the week names it: "Today, December 13", "Friday, December 18". */
function dayName({ date, isToday }: { date: string; isToday: boolean }): string {
  return isToday ? `Today, ${monthDay(date)}` : longDate(date);
}

/** People in a line of credits: a line may break between two names but never inside one. */
function names(people: string[]): string {
  return list(people.map((person) => person.replaceAll(" ", "\u00a0")));
}

function countOf(n: number, thing: string): string {
  return `${n} ${n === 1 ? thing : `${thing}s`}`;
}

/**
 * The week as one grid, every day's name on one of a few fixed edges all the way down. A quiet
 * film (no day with more than three showings) sets its week three days to a row, each column
 * wide enough for three showtimes, the name over the times. A film with a busier day keeps the
 * page's two columns; in a row whose days have three showings or fewer each name stands beside
 * its times, the name in the first two slots of the showtimes' pitch and the times in the other
 * three, and a row with a busier day has both names over their times. The days before a film
 * opens are not listed: the seats at the top and the opening line already say so. The week ends
 * on the next day to go on sale, taking the rest of the last row, or a row of its own.
 */
const FEW = 3;

type Cell = { kind: "day"; day: FilmDay } | { kind: "none"; days: FilmDay[] } | { kind: "later" };

function weekGrid({ days, opens }: FilmPage) {
  const cells: Cell[] = [];
  for (const day of days) {
    const last = cells.at(-1);
    if (day.showings.length > 0) cells.push({ kind: "day", day });
    else if (opens && day.date < opens) continue;
    else if (last?.kind === "none") last.days.push(day);
    else cells.push({ kind: "none", days: [day] });
  }
  const columns = days.every((day) => day.showings.length <= FEW) ? 3 : 2;
  // The closing day takes the rest of the last row, or the whole of a row of its own.
  const closingRow = cells.length % columns === 0;
  const closingSpan = columns - (cells.length % columns);
  cells.push({ kind: "later" });

  const rows: Cell[][] = [];
  for (let i = 0; i < cells.length; i += columns) rows.push(cells.slice(i, i + columns));
  return { rows, columns, closingRow, closingSpan };
}

/** Why a run of days has nothing: the film has finished here, or has a gap. */
function whyNone(run: FilmDay[], days: FilmDay[]): string {
  const later = days.slice(days.indexOf(run[run.length - 1]) + 1);
  if (later.some((day) => day.showings.length > 0)) return "No showings.";
  const before = days
    .slice(0, days.indexOf(run[0]))
    .reverse()
    .find((day) => day.showings.length > 0);
  return before ? `No showings after ${weekdayName(before.date)}.` : "No showings this week.";
}

/** How many of a day's showings are already gone, as Now showing counts them; nothing when none are. */
function soldOutNote(showings: ShowingSummary[]): string | null {
  const soldOut = showings.filter((showing) => showing.status === "sold-out").length;
  if (soldOut === 0) return null;
  return `${countOf(soldOut, "showing")} ${soldOut === 1 ? "is" : "are"} sold\u00a0out.`;
}

const withSeats = (day: FilmDay) => day.showings.filter((showing) => showing.status !== "sold-out");

/**
 * A day's name in the title size, and on its baseline anything worth knowing about the day ("3
 * showings are sold out."); the date under it, quiet.
 */
function DayHead({ name, note, date, id }: { name: string; note?: string | null; date: string; id?: string }) {
  return (
    <div className="film__day-head">
      <h3 className="film__day-name" id={id}>
        {name}
      </h3>
      {note && <p className="film__day-note">{note}</p>}
      <p className="film__day-line">{date}</p>
    </div>
  );
}

type InRow = { floor: React.CSSProperties; beside: boolean };

const dayClass = (...names: (string | false)[]) => ["film__day", ...names].filter(Boolean).join(" ");

function Day({ day, page, row, chosen, floor, beside }: { day: FilmDay; page: FilmPage; row: FilmDay[]; chosen: boolean } & InRow) {
  const note = soldOutNote(day.showings);
  // A sold-out time gets one line to the next day that still has seats, unless that day is
  // already beside it in the same row.
  const later = note
    ? page.days.find((other) => other.date > day.date && withSeats(other).length > 0)
    : undefined;
  const pointTo = later && !row.includes(later) ? later : undefined;

  return (
    <li
      className={dayClass(beside && "film__day--beside", chosen && "film__day--chosen")}
      id={day.date}
      style={floor}
    >
      <DayHead
        name={day.isToday ? "Today" : weekdayName(day.date)}
        note={note}
        date={day.isToday ? longDate(day.date) : monthDay(day.date)}
        id={`${day.date}-name`}
      />
      <Showtimes showings={day.showings} label={`Showings, ${dayName(day)}`} />
      {pointTo && (
        <p className="film__next-day">
          Sold out at your time? <TextLink to={{ hash: pointTo.date }}>{weekdayName(pointTo.date)}</TextLink> has
          seats at{" "}
          {withSeats(pointTo).length === pointTo.showings.length
            ? "every showing."
            : `${withSeats(pointTo).length} of its ${countOf(pointTo.showings.length, "showing")}.`}
        </p>
      )}
    </li>
  );
}

function NoShowings({ run, days, floor, beside }: { run: FilmDay[]; days: FilmDay[] } & InRow) {
  const first = run[0].isToday ? "Today" : weekdayName(run[0].date);
  const last = run[run.length - 1];
  return (
    <li className={dayClass(beside && "film__day--beside", "film__day--quiet")} style={floor}>
      <DayHead
        name={run.length === 1 ? first : `${first} to ${weekdayName(last.date)}`}
        date={run.length === 1 ? monthDay(run[0].date) : `${monthDay(run[0].date)} to ${monthDay(last.date)}`}
      />
      <p className="film__on-sale">{whyNone(run, days)}</p>
    </li>
  );
}

/** Past the week: the next day goes on sale as the week moves on. */
function onSale({ days, nextOnSale }: FilmPage): string {
  return `On sale ${nextOnSale.from === days[1]?.date ? "tomorrow" : `from ${longDate(nextOnSale.from)}`}.`;
}

export default function Film({ loaderData: page }: Route.ComponentProps) {
  const { film, days, opens, prices, nextOnSale } = page;
  const showings = days.flatMap((day) => day.showings);
  const { rows, columns, closingRow, closingSpan } = weekGrid(page);
  // The day the customer jumped to from the seats is the day they chose, so it is lit. The hash
  // never reaches the server, so it is read once the page is running, not while it renders.
  const { hash } = useLocation();
  const [chosen, setChosen] = useState("");
  useEffect(() => setChosen(hash.slice(1)), [hash]);

  return (
    <main className="page film">
      <div className="film__top">
        <div className="film__name">
          <BackLink to="/">Now showing</BackLink>
          <h1 className="film__title">{film.title}</h1>
        </div>
        <DayPicker
          label={`Days ${film.title} is showing`}
          date={days.some((day) => day.date === chosen) ? chosen : undefined}
          days={days.map((day) => ({
            date: day.date,
            isToday: day.isToday,
            to: day.showings.length > 0 ? `#${day.date}` : null,
            // The figure alone under each seat; the page says "showings" once, before the first.
            note: day.showings.length > 0 ? String(day.showings.length) : null,
            label: `${dayName(day)}, ${
              day.showings.length > 0 ? countOf(day.showings.length, "showing") : "no showings"
            }`,
          }))}
        />
      </div>

      <div className="film__show">
        <div className="film__words">
          <FilmFacts film={film} />
          {opens && <p className="film__opens">Opens {longDate(opens)}</p>}
          <p className="film__synopsis">{film.synopsis}</p>
          <dl className="film__credits">
            <div>
              <dt>Directed by</dt> <dd>{names(film.director.split(", "))}</dd>
            </div>
            <div>
              <dt>Starring</dt> <dd>{names(film.cast)}</dd>
            </div>
            {!opens && (
              <div>
                <dt>Released</dt> <dd>{monthDay(film.releaseDate)}</dd>
              </div>
            )}
          </dl>
        </div>
        <LitScreen film={film} eager />
      </div>

      <section className="film__week" aria-labelledby="film-week">
        <div className="film__week-head">
          <h2 className="film__section" id="film-week">
            Showings this week
          </h2>
          {showings.length > 0 && (
            <p className="film__price">
              {seatPrices(
                showings.map((showing) => showing.price),
                prices,
              )}
            </p>
          )}
        </div>
        <ol className={`film__days film__days--${columns}`}>
          {rows.flatMap((row) => {
            const rowDays = row.flatMap((cell) => (cell.kind === "day" ? [cell.day] : []));
            // Every showtime in a row keeps room for the row's largest room, so the row lines up.
            const floor = {
              "--showtimes-floor": `${roomFloor(rowDays.flatMap((day) => day.showings))}px`,
            } as React.CSSProperties;
            const beside = columns === 2 && rowDays.every((day) => day.showings.length <= FEW);
            return row.map((cell) =>
              cell.kind === "day" ? (
                <Day
                  key={cell.day.date}
                  day={cell.day}
                  page={page}
                  row={rowDays}
                  chosen={cell.day.date === chosen}
                  floor={floor}
                  beside={beside}
                />
              ) : cell.kind === "none" ? (
                <NoShowings key={cell.days[0].date} run={cell.days} days={days} floor={floor} beside={beside} />
              ) : closingRow ? (
                <li key="later" className="film__day film__day--quiet film__day--closing">
                  <div className="film__day-head">
                    <h3 className="film__day-name">{longDate(nextOnSale.date)}</h3>
                    <p className="film__day-line">{onSale(page)}</p>
                  </div>
                </li>
              ) : (
                <li
                  key="later"
                  className={dayClass(beside && "film__day--beside", "film__day--quiet", "film__day--rest")}
                  style={{ "--film-span": closingSpan } as React.CSSProperties}
                >
                  <DayHead name={weekdayName(nextOnSale.date)} date={monthDay(nextOnSale.date)} />
                  <p className="film__on-sale">{onSale(page)}</p>
                </li>
              ),
            );
          })}
        </ol>
      </section>
    </main>
  );
}
