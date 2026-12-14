// What the customer has chosen about the site itself, kept in two cookies: their cinema and
// whether the house lights are up (light) or down (dark). Plain functions over the Cookie
// header, with nothing from React Router.

import { defaultCinema, findCinema, type Cinema } from "~/data/cinemas";

export type Theme = "light" | "dark";

export type Preferences = {
  /** Undefined until the customer chooses: the page then follows the device's setting. */
  theme: Theme | undefined;
  cinema: Cinema;
};

const ONE_YEAR = 60 * 60 * 24 * 365;

/** The cookies a request came with, by name. */
export function readCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const pair of (header ?? "").split(";")) {
    const at = pair.indexOf("=");
    if (at <= 0) continue;
    try {
      cookies.set(pair.slice(0, at).trim(), decodeURIComponent(pair.slice(at + 1).trim()));
    } catch {
      // A value that can't be read ("%") is a cookie the site never set: the same as none.
    }
  }
  return cookies;
}

/**
 * Whether the browser reached the site over HTTPS, so its cookies can be Secure. In production the
 * app listens on plain HTTP behind a proxy that ends TLS and says so in X-Forwarded-Proto. On
 * localhost there is no proxy and no TLS, and a browser may drop a Secure cookie there.
 */
export function overHttps(request: Request): boolean {
  if (new URL(request.url).protocol === "https:") return true;
  // A chain of proxies lists one scheme each: the first is the one the browser used.
  const forwarded = request.headers.get("X-Forwarded-Proto")?.split(",")[0].trim().toLowerCase();
  return forwarded === "https";
}

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

export function readPreferences(cookieHeader: string | null): Preferences {
  const cookies = readCookies(cookieHeader);
  const theme = cookies.get("theme");
  return {
    theme: isTheme(theme) ? theme : undefined,
    cinema: findCinema(cookies.get("cinema")) ?? defaultCinema,
  };
}

/** A Set-Cookie value that keeps a preference for a year: Secure when the request came over HTTPS. */
export function preferenceCookie(name: "theme" | "cinema", value: string, { secure = false } = {}): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
