import { data } from "react-router";

import { missingPage } from "~/booking/missing";

/** An address no page has: a real 404, worded by the error page in `site/site.tsx`. */
export function loader() {
  throw data(missingPage, { status: 404 });
}

// Never rendered (the loader always throws), but a route without a component would be a resource
// route, answering the 404 as bare data instead of as a page.
export default function Nowhere() {
  return null;
}
