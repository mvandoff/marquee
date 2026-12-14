import { isRouteErrorResponse, useLocation } from "react-router";

import { clockTime, list, longDate, weekdayName } from "~/booking/format";
import { readMissing, type Missing } from "~/booking/missing";
import { dayPath, filmPath, nowShowingPath } from "~/booking/paths";
import { BookingCode } from "~/components/bar-code/bar-code";
import { ButtonLink } from "~/components/button/button";
import { SeatMap } from "~/components/seat-map/seat-map";
import { TextLink } from "~/components/text-link/text-link";
import { useToday } from "~/components/use-today";
import { rooms } from "~/data/rooms";
import "./error-page.css";

/** The most of a mistyped address worth repeating back. */
const SHOWN_PATH = 48;

type Said = {
  title: string;
  words: React.ReactNode;
  /** At most two quiet ways on, beside the one lit button, each useful for this kind of miss. */
  links: { to: string; label: React.ReactNode; reload?: boolean }[];
};

/** The address as the customer typed it, cut short if it runs on. */
function Address({ path }: { path: string }) {
  const shown = path.length > SHOWN_PATH ? `${path.slice(0, SHOWN_PATH - 1)}…` : path;
  return <span className="error-page__address">{shown}</span>;
}

/** A title or a date with no-break spaces, so a line never breaks inside one. */
function keepWhole(words: string): string {
  return words.replaceAll(" ", "\u00a0");
}

/** "today's", or the day named: "Friday's". */
function dayWord(date: string, today: string): string {
  return date === today ? "today's" : `${weekdayName(date)}'s`;
}

function sayMissing(missing: Missing, path: string, today: string): Said {
  switch (missing.kind) {
    case "page":
      return {
        title: "There's nothing at this address",
        words: (
          <>
            No page has the address <Address path={path} />. Check it for a typing mistake.
          </>
        ),
        links: [],
      };

    case "film": {
      const opening = missing.opening;
      const later =
        opening.length > 0
          ? `, and ${list(opening.map((film) => keepWhole(film.title)))} ${opening.length === 1 ? "opens" : "open"} on ${weekdayName(opening[0].date)}`
          : "";
      const links: Said["links"] = [];
      if (missing.guess) {
        links.push({ to: filmPath(missing.guess.slug), label: <>Looking for {missing.guess.title}?</> });
      }
      if (opening.length > 0 && links.length === 0) {
        links.push({ to: dayPath(opening[0].date, today), label: `See ${dayWord(opening[0].date, today)} showings` });
      }
      return {
        title: "We aren't showing a film at this address",
        words: (
          <>
            No film has the address <Address path={path} />. {missing.today} films are showing today
            {later}.
          </>
        ),
        links,
      };
    }

    case "ticket":
      return {
        title: "There's no ticket at this address",
        words: (
          <>
            {missing.code ? (
              <>
                No booking has the code <BookingCode code={missing.code} className="error-page__address" />.
              </>
            ) : (
              "This address has no booking code in it."
            )}{" "}
            Your code is in the email we sent when you booked, under the bar code.
          </>
        ),
        links: [],
      };

    case "showing":
      switch (missing.state) {
        case "over":
          return {
            title: "This showing is over",
            words: (
              <>
                {keepWhole(missing.film.title)} played at {clockTime(missing.time)} on{" "}
                {keepWhole(longDate(missing.date))}, on Screen {missing.screen} at {missing.cinema}.
              </>
            ),
            links: [{ to: filmPath(missing.film.slug), label: "Other showings of this film" }],
          };
        case "later":
          return {
            title: "Seats for this day aren't on sale yet",
            words: (
              <>
                Seats go on sale a week ahead, so {keepWhole(longDate(missing.date))} opens on{" "}
                {keepWhole(longDate(missing.onSale))}.
              </>
            ),
            links: [],
          };
        case "none":
          return {
            title: "There's no showing at this address",
            words: (
              <>
                {missing.cinema} has nothing on Screen {missing.screen} at {clockTime(missing.time)} on{" "}
                {keepWhole(longDate(missing.date))}.
              </>
            ),
            links:
              missing.date === today
                ? []
                : [{ to: dayPath(missing.date, today), label: `See ${dayWord(missing.date, today)} showings` }],
          };
        case "unknown":
          return {
            title: "There's no showing at this address",
            words: (
              <>
                No showing has the address <Address path={path} />. Check it for a typing mistake.
              </>
            ),
            links: [],
          };
      }
  }
}

/** What went wrong, in the house's words: a miss by its kind, or a fault on the house's side. */
function say(error: unknown, path: string, today: string): Said {
  if (isRouteErrorResponse(error) && error.status === 404) return sayMissing(readMissing(error.data), path, today);
  return {
    title: "Something went wrong on our side",
    words: "This page didn't load. Nothing you did caused it. Try again in a moment.",
    links: [{ to: path, label: "Try again", reload: true }],
  };
}

/** The document's title for an error page. */
export function errorTitle(error: unknown): string {
  // A title names no day, so it needs no today.
  return `${say(error, "/", "").title}: Marquee Cinemas`;
}

/**
 * The page for an address that leads nowhere, or for a fault: what happened, the one lit way back
 * to booking, and the house itself, empty, with nothing on its screen.
 */
export function ErrorPage({ error }: { error: unknown }) {
  const { pathname } = useLocation();
  const { title, words, links } = say(error, pathname, useToday());
  // A fault's stack, while developing only: it stands where the empty house would.
  const stack =
    import.meta.env.DEV && !isRouteErrorResponse(error) && error instanceof Error ? error.stack : undefined;

  return (
    <main className="page error-page">
      <div className="error-page__lead">
        <h1 className="error-page__title">{title}</h1>
        <p className="error-page__words">{words}</p>
        <div className="error-page__ways">
          <ButtonLink to={nowShowingPath()}>See what's showing</ButtonLink>
          {links.map((link) => (
            <TextLink key={link.to} to={link.to} reloadDocument={link.reload}>
              {link.label}
            </TextLink>
          ))}
        </div>
      </div>
      {stack ? (
        <pre className="error-page__stack">
          <code>{stack}</code>
        </pre>
      ) : (
        <EmptyHouse />
      )}
    </main>
  );
}

/** The large room as the seat picker draws it, every seat free and nothing on its screen. */
function EmptyHouse() {
  return (
    <div className="error-page__house">
      <SeatMap room={rooms.large} screen="Nothing showing" />
    </div>
  );
}
