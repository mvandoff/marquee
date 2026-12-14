import { redirect } from "react-router";

import type { Route } from "./+types/preferences";
import { isTheme, preferenceCookie } from "~/booking/preferences";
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

  const theme = form.get("theme");
  if (isTheme(theme)) headers.append("Set-Cookie", preferenceCookie("theme", theme));

  const cinema = findCinema(String(form.get("cinema") ?? ""));
  if (cinema) headers.append("Set-Cookie", preferenceCookie("cinema", cinema.slug));

  return redirect(safePath(form.get("returnTo")), { headers });
}

export function loader() {
  return redirect("/");
}
