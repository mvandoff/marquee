// What plays where and when, and how full each showing is. Three kinds of day: the quiet
// weekdays, the ordinary weekend, and the opening weekend of Avengers: Doomsday and
// Dune: Part Three, when the two big rooms and two of the medium ones are given over to them.
//
// Slots on one screen never overlap: each leaves the film's runtime plus 25 minutes.

import { OPENING_DAY } from "./calendar";

export type Slot = {
  /** 1 to 8. */
  screen: number;
  /** 24-hour, "19:45". */
  time: string;
  film: string;
  /** The share of the room already sold, 0 to 1. 1 is sold out. */
  sold: number;
};

type DayKind = "quiet" | "weekend" | "opening";

const AVENGERS = "avengers-doomsday";
const DUNE = "dune-part-three";
const HUNGER_GAMES = "the-hunger-games-sunrise-on-the-reaping";
const FOCKER = "focker-in-law";
const VIOLENT_NIGHT = "violent-night-2";
const HEXED = "hexed";
const SPIDER_MAN = "spider-man-brand-new-day";
const EBENEZER = "ebenezer";
const ELSINORE = "elsinore";
const PAPER_TIGER = "paper-tiger";

/** Friday 18 December: the evening showings of the two openers went within minutes. */
const openingFriday: Slot[] = [
  { screen: 1, time: "10:00", film: AVENGERS, sold: 0.71 },
  { screen: 1, time: "13:15", film: AVENGERS, sold: 0.9 },
  { screen: 1, time: "16:30", film: AVENGERS, sold: 0.97 },
  { screen: 1, time: "19:45", film: AVENGERS, sold: 1 },
  { screen: 1, time: "23:00", film: AVENGERS, sold: 0.86 },
  { screen: 3, time: "11:30", film: AVENGERS, sold: 0.78 },
  { screen: 3, time: "14:45", film: AVENGERS, sold: 0.94 },
  { screen: 3, time: "18:00", film: AVENGERS, sold: 1 },
  { screen: 3, time: "21:15", film: AVENGERS, sold: 1 },

  { screen: 2, time: "10:30", film: DUNE, sold: 0.48 },
  { screen: 2, time: "13:45", film: DUNE, sold: 0.66 },
  { screen: 2, time: "17:00", film: DUNE, sold: 0.95 },
  { screen: 2, time: "20:15", film: DUNE, sold: 1 },
  { screen: 2, time: "23:30", film: DUNE, sold: 0.74 },
  { screen: 4, time: "12:00", film: DUNE, sold: 0.59 },
  { screen: 4, time: "15:15", film: DUNE, sold: 0.88 },
  { screen: 4, time: "18:30", film: DUNE, sold: 1 },
  { screen: 4, time: "21:45", film: DUNE, sold: 0.96 },

  { screen: 5, time: "11:00", film: HUNGER_GAMES, sold: 0.12 },
  { screen: 5, time: "14:30", film: SPIDER_MAN, sold: 0.09 },
  { screen: 5, time: "18:15", film: HUNGER_GAMES, sold: 0.41 },
  { screen: 5, time: "21:45", film: VIOLENT_NIGHT, sold: 0.33 },

  { screen: 6, time: "10:15", film: HEXED, sold: 0.38 },
  { screen: 6, time: "12:45", film: HEXED, sold: 0.52 },
  { screen: 6, time: "15:15", film: HEXED, sold: 0.31 },
  { screen: 6, time: "17:45", film: FOCKER, sold: 0.44 },
  { screen: 6, time: "20:15", film: FOCKER, sold: 0.57 },

  { screen: 7, time: "11:45", film: FOCKER, sold: 0.1 },
  { screen: 7, time: "14:15", film: EBENEZER, sold: 0.06 },
  { screen: 7, time: "16:45", film: PAPER_TIGER, sold: 0.14 },
  { screen: 7, time: "19:30", film: EBENEZER, sold: 0.29 },
  { screen: 7, time: "22:00", film: PAPER_TIGER, sold: 0.21 },

  { screen: 8, time: "13:00", film: ELSINORE, sold: 0.08 },
  { screen: 8, time: "15:30", film: VIOLENT_NIGHT, sold: 0.17 },
  { screen: 8, time: "18:00", film: ELSINORE, sold: 0.36 },
  { screen: 8, time: "20:30", film: VIOLENT_NIGHT, sold: 0.48 },
];

/** Saturday 19 December: the same programme a day on, with a little more room in it. */
const openingSaturday: Slot[] = openingFriday.map((slot) => {
  const opener = slot.film === AVENGERS || slot.film === DUNE;
  if (!opener) return { ...slot, sold: Math.min(0.85, slot.sold * 1.5 + 0.1) };
  if (slot.sold === 1) return { ...slot, sold: slot.time === "18:00" ? 1 : 0.93 };
  return { ...slot, sold: slot.sold * 0.82 };
});

/** Sunday 13 December: an ordinary weekend, before the openers arrive. */
const weekend: Slot[] = [
  { screen: 1, time: "11:00", film: HUNGER_GAMES, sold: 0.22 },
  { screen: 1, time: "14:30", film: HUNGER_GAMES, sold: 0.46 },
  { screen: 1, time: "18:00", film: HUNGER_GAMES, sold: 0.58 },
  { screen: 1, time: "21:15", film: HUNGER_GAMES, sold: 0.31 },

  { screen: 2, time: "12:00", film: FOCKER, sold: 0.18 },
  { screen: 2, time: "14:30", film: FOCKER, sold: 0.37 },
  { screen: 2, time: "17:00", film: FOCKER, sold: 0.49 },
  { screen: 2, time: "19:30", film: FOCKER, sold: 0.4 },

  { screen: 3, time: "11:30", film: VIOLENT_NIGHT, sold: 0.11 },
  { screen: 3, time: "14:00", film: VIOLENT_NIGHT, sold: 0.26 },
  { screen: 3, time: "16:30", film: VIOLENT_NIGHT, sold: 0.35 },
  { screen: 3, time: "19:00", film: VIOLENT_NIGHT, sold: 0.62 },
  { screen: 3, time: "21:30", film: VIOLENT_NIGHT, sold: 0.44 },

  { screen: 4, time: "10:30", film: HEXED, sold: 0.41 },
  { screen: 4, time: "13:00", film: HEXED, sold: 0.67 },
  { screen: 4, time: "15:30", film: HEXED, sold: 0.52 },
  { screen: 4, time: "18:00", film: SPIDER_MAN, sold: 0.2 },

  { screen: 5, time: "12:30", film: SPIDER_MAN, sold: 0.13 },
  { screen: 5, time: "15:45", film: EBENEZER, sold: 0.19 },
  { screen: 5, time: "18:30", film: EBENEZER, sold: 0.33 },
  { screen: 5, time: "21:15", film: EBENEZER, sold: 0.24 },

  { screen: 6, time: "13:30", film: ELSINORE, sold: 0.3 },
  { screen: 6, time: "16:00", film: ELSINORE, sold: 0.45 },
  { screen: 6, time: "18:30", film: ELSINORE, sold: 0.55 },

  { screen: 7, time: "14:00", film: PAPER_TIGER, sold: 0.16 },
  { screen: 7, time: "17:00", film: PAPER_TIGER, sold: 0.28 },
  { screen: 7, time: "20:00", film: PAPER_TIGER, sold: 0.39 },
];

/** Monday to Thursday: two screens stay dark and the rest are mostly empty. */
const quiet: Slot[] = [
  { screen: 1, time: "13:00", film: HUNGER_GAMES, sold: 0.03 },
  { screen: 1, time: "16:30", film: HUNGER_GAMES, sold: 0.07 },
  { screen: 1, time: "20:00", film: HUNGER_GAMES, sold: 0.16 },

  { screen: 3, time: "13:30", film: FOCKER, sold: 0.05 },
  { screen: 3, time: "16:00", film: FOCKER, sold: 0.04 },
  { screen: 3, time: "18:30", film: FOCKER, sold: 0.19 },

  { screen: 4, time: "14:00", film: VIOLENT_NIGHT, sold: 0.02 },
  { screen: 4, time: "16:45", film: VIOLENT_NIGHT, sold: 0.06 },
  { screen: 4, time: "19:30", film: VIOLENT_NIGHT, sold: 0.22 },

  { screen: 5, time: "13:15", film: HEXED, sold: 0.09 },
  { screen: 5, time: "15:45", film: HEXED, sold: 0.14 },
  { screen: 5, time: "18:15", film: SPIDER_MAN, sold: 0.05 },

  { screen: 6, time: "14:30", film: EBENEZER, sold: 0.03 },
  { screen: 6, time: "17:15", film: PAPER_TIGER, sold: 0.08 },
  { screen: 6, time: "20:15", film: EBENEZER, sold: 0.15 },

  { screen: 7, time: "15:00", film: ELSINORE, sold: 0.06 },
  { screen: 7, time: "17:45", film: ELSINORE, sold: 0.18 },
  { screen: 7, time: "20:15", film: PAPER_TIGER, sold: 0.12 },
];

/**
 * The quiet days are one programme, but no two sell alike: Monday is the emptiest, and the week
 * picks up towards the openers. Tuesday sells exactly as written, as the other days are scaled from it.
 */
const quietPickUp: Record<number, number> = { 1: 0.6, 2: 1, 3: 1.35, 4: 1.8 };

function quietOn(date: string): Slot[] {
  const pickUp = quietPickUp[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? 1;
  if (pickUp === 1) return quiet;
  return quiet.map((slot) => ({ ...slot, sold: Math.round(Math.min(0.9, slot.sold * pickUp) * 1000) / 1000 }));
}

function dayKind(date: string): DayKind {
  if (date >= OPENING_DAY) return "opening";
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6 ? "weekend" : "quiet";
}

/** The day's programme at one cinema, as its head office sent it. */
export function programmeFor(date: string): Slot[] {
  switch (dayKind(date)) {
    case "opening":
      return date === OPENING_DAY ? openingFriday : openingSaturday;
    case "weekend":
      return weekend;
    case "quiet":
      return quietOn(date);
  }
}

/** One seat at a matinee and in the evening, in cents, and when the evening starts. */
export const prices = { matinee: 1250, evening: 1650, eveningFrom: "16:00" };

/** Before 4 pm is a matinee. In cents. */
export function priceFor(time: string): number {
  return time < prices.eveningFrom ? prices.matinee : prices.evening;
}
