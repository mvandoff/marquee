import { Outlet } from "react-router";

import type { Route } from "./+types/site";
import { ErrorPage, errorTitle } from "~/components/error-page/error-page";

/**
 * Every page, inside the root's document. It adds nothing to a page; it is here for its error
 * boundary. The root's boundary would swap the whole document (header, footer and the scripts in
 * it) for a new one, and on a client-side navigation React then renders those scripts afresh,
 * which it warns about. Caught here, a miss replaces only the page.
 */
export default function Site() {
  return <Outlet />;
}

export function meta({ error }: Route.MetaArgs) {
  // A page names itself; this only names the error page that stands in for one.
  return error ? [{ title: errorTitle(error) }] : [];
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage error={error} />;
}
