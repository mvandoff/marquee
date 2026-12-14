import { Form, Link, useLocation, useSubmit } from "react-router";

import type { Theme } from "~/booking/preferences";
import type { Cinema } from "~/data/cinemas";
import "./site-header.css";

/** The mark: the plan of a small room under its screen, with one seat lit. Yours. */
function Mark() {
  const rows = [4, 5, 4];
  return (
    <svg className="site-header__mark" viewBox="0 0 36 30" width="36" height="30" aria-hidden="true">
      <path className="site-header__mark-screen" d="M3.5 7Q18 0.5 32.5 7" />
      {rows.flatMap((count, row) =>
        Array.from({ length: count }, (_, seat) => {
          const across = (seat / (count - 1)) * 2 - 1;
          const lit = row === 1 && seat === 3;
          return (
            <circle
              key={`${row}-${seat}`}
              className={lit ? "site-header__mark-lit" : "site-header__mark-seat"}
              cx={18 + across * (count - 1) * 3}
              cy={12.5 + row * 6 + (1 - across ** 2) * 1.8}
              r={lit ? 2.6 : 1.9}
            />
          );
        }),
      )}
    </svg>
  );
}

/** A house light in the ceiling: shining when the button turns the lights up, dark when it turns them down. */
function HouseLight({ shining }: { shining: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d="M3 1.5h14M10 1.5v3.5" />
      <path className="site-header__lamp" d="M4.5 10.5a5.5 5.5 0 0 1 11 0Z" />
      <path d="M8.25 10.5a1.75 1.75 0 0 0 3.5 0" />
      {shining && <path d="M10 14.5v4M5.6 13.2l-2.1 3.3M14.4 13.2l2.1 3.3" />}
    </svg>
  );
}

function chooseTheme(event: React.MouseEvent, theme: Theme) {
  // With scripting, the switch sets the cookie and the page itself. Without, the form posts.
  event.preventDefault();
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  document.documentElement.dataset.theme = theme;
}

/**
 * What a route's `handle` can say to the header: the cinema its page belongs to, from its loader's
 * data, when the page is about one showing's seats and changing cinema would abandon them.
 */
export type HeaderHandle = { cinema?: (data: never) => Cinema | null | undefined };

export function SiteHeader({
  cinemas,
  cinema,
  fixed,
}: {
  cinemas: Cinema[];
  cinema: string;
  /** The cinema this page belongs to: said as plain words, not offered as a switch. */
  fixed?: Cinema | null;
}) {
  const location = useLocation();
  const submit = useSubmit();
  const here = location.pathname + location.search;
  // A showing belongs to its cinema, so changing cinema there goes back to what's on.
  const afterCinema = location.pathname.startsWith("/showings") ? "/" : here;

  return (
    <header className="site-header">
      <Link className="site-header__home" to="/" aria-label="Marquee Cinemas, now showing">
        <Mark />
        <span className="site-header__name">Marquee Cinemas</span>
      </Link>

      {fixed ? (
        <p className="site-header__cinema">
          <span className="site-header__cinema-label">Your cinema</span>
          <span className="site-header__cinema-fixed">
            {fixed.name}, {fixed.town}
          </span>
        </p>
      ) : (
        <Form
          className="site-header__cinema"
          method="post"
          action="/preferences"
          onChange={(event) => submit(event.currentTarget)}
        >
          <input type="hidden" name="returnTo" value={afterCinema} />
          <label className="site-header__cinema-label" htmlFor="site-header-cinema">
            Your cinema
          </label>
          <span className="site-header__cinema-field">
            <select id="site-header-cinema" name="cinema" defaultValue={cinema} key={cinema}>
              {cinemas.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}, {option.town}
                </option>
              ))}
            </select>
            <svg
              className="site-header__chevron"
              viewBox="0 0 12 12"
              width="12"
              height="12"
              aria-hidden="true"
            >
              <path d="M2.5 4.5 6 8l3.5-3.5" />
            </svg>
          </span>
          <noscript>
            <button className="site-header__cinema-go" type="submit">
              Change
            </button>
          </noscript>
        </Form>
      )}

      {/* The theme is the house lights: down is dark, up is light. Only the way out of the current one shows. */}
      <form className="site-header__lights" method="post" action="/preferences">
        <input type="hidden" name="returnTo" value={here} />
        <button
          className="site-header__light site-header__light--up"
          name="theme"
          value="light"
          aria-label="Lights up: switch to the light theme"
          onClick={(event) => chooseTheme(event, "light")}
        >
          <HouseLight shining />
          Lights up
        </button>
        <button
          className="site-header__light site-header__light--down"
          name="theme"
          value="dark"
          aria-label="Lights down: switch to the dark theme"
          onClick={(event) => chooseTheme(event, "dark")}
        >
          <HouseLight shining={false} />
          Lights down
        </button>
      </form>
    </header>
  );
}
