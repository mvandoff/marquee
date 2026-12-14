import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useMatches,
  useRouteLoaderData,
} from "react-router";

import "@fontsource-variable/mona-sans/wdth.css";

import type { Route } from "./+types/root";
import "./app.css";
import { readPreferences } from "./booking/preferences";
import { ErrorPage } from "./components/error-page/error-page";
import { SiteFooter } from "./components/site-footer/site-footer";
import { SiteHeader, type HeaderHandle } from "./components/site-header/site-header";
import { cinemas, defaultCinema } from "./data/cinemas";
import { today } from "./data/clock.server";

export function loader({ request }: Route.LoaderArgs) {
  const { theme, cinema } = readPreferences(request.headers.get("Cookie"));
  // The server decides what today is, and every component reads it from here (useToday).
  return { theme, cinema: cinema.slug, today: today() };
}

// Asked again on every navigation, with the page's own loader, so today is never older than the page.
export function shouldRevalidate() {
  return true;
}

export function Layout({ children }: { children: React.ReactNode }) {
  // Undefined when the root loader itself failed: the shell still renders, on the defaults.
  const preferences = useRouteLoaderData<typeof loader>("root");
  // A page about one showing's seats names its cinema in the header instead of offering a switch.
  const fixed = useMatches()
    .map((match) => (match.handle as HeaderHandle | undefined)?.cinema?.(match.loaderData as never))
    .find(Boolean);

  return (
    // No data-theme until the customer chooses one: the page then follows the device's setting.
    <html lang="en" data-theme={preferences?.theme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" sizes="32x32" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        <SiteHeader cinemas={cinemas} cinema={preferences?.cinema ?? defaultCinema.slug} fixed={fixed} />
        {children}
        <SiteFooter />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

// Only for a fault in the root itself: every page's misses and faults are caught a level down,
// in routes/site/site.tsx, so the document isn't rebuilt for them.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage error={error} />;
}
