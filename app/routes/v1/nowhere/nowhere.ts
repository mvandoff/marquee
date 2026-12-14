// Any other address under /v1, by any method: a 404 in the API's own shape, not the site's page.

import { notFound } from "../api";

export function loader() {
  return notFound("The API has nothing at this address.");
}

export function action() {
  return notFound("The API has nothing at this address.");
}
