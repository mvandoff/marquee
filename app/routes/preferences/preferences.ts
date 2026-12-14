import { redirect } from "react-router";

import type { Route } from "./+types/preferences";
import { isTheme, overHttps, preferenceCookie } from "~/booking/preferences";
import { findCinema } from "~/data/cinemas";

/** Only ever send the customer back to a page of this site. */
function safePath(value: FormDataEntryValue | null): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}

/** Saves the cinema or the theme the header's forms post, then returns to the page they came from. */
export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const headers = new Headers();
  const secure = overHttps(request);

  const theme = form.get("theme");
  if (isTheme(theme)) headers.append("Set-Cookie", preferenceCookie("theme", theme, { secure }));

  const cinema = findCinema(String(form.get("cinema") ?? ""));
  if (cinema) headers.append("Set-Cookie", preferenceCookie("cinema", cinema.slug, { secure }));

  return redirect(safePath(form.get("returnTo")), { headers });
}

export function loader() {
  return redirect("/");
}
