import { useRouteLoaderData } from "react-router";

import { PINNED_TODAY } from "~/data/calendar";

/**
 * Today, ISO 8601, as the server decided it for this page (the root loader's). A component never
 * works it out for itself: the browser's clock and time zone can disagree with the server's, and
 * the page it hydrates would then disagree with the one the server sent.
 */
export function useToday(): string {
  // Only the root's own error page, for a root loader that failed, has no loader data. All it
  // shows is a fault and the way back to now showing, which names no day.
  return useRouteLoaderData<{ today: string }>("root")?.today ?? PINNED_TODAY;
}
