// Marquee's eight locations. Invented for the fixture: a regional chain in Virginia.

import type { RoomSize } from "./rooms";

export type Cinema = {
  slug: string;
  /** The location's name, said after "Marquee". */
  name: string;
  town: string;
  /** Screen 1 first. */
  screens: RoomSize[];
};

const screens: RoomSize[] = [
  "large",
  "large",
  "medium",
  "medium",
  "medium",
  "small",
  "small",
  "small",
];

export const cinemas: Cinema[] = [
  { slug: "broad-street", name: "Broad Street", town: "Richmond", screens },
  { slug: "short-pump", name: "Short Pump", town: "Glen Allen", screens },
  { slug: "midlothian", name: "Midlothian", town: "Chesterfield", screens },
  { slug: "caroline-street", name: "Caroline Street", town: "Fredericksburg", screens },
  { slug: "water-street", name: "Water Street", town: "Charlottesville", screens },
  { slug: "colley-avenue", name: "Colley Avenue", town: "Norfolk", screens },
  { slug: "monticello-avenue", name: "Monticello Avenue", town: "Williamsburg", screens },
  { slug: "market-square", name: "Market Square", town: "Roanoke", screens },
];

export const defaultCinema = cinemas[0];

/** Every location is in Virginia, so one zone gives the local time at all of them. */
export const TIME_ZONE = "America/New_York";

export function findCinema(slug: string | undefined): Cinema | undefined {
  return cinemas.find((cinema) => cinema.slug === slug);
}
