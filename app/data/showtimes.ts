// Every showing the programme gives a cinema on a day, and the seats of each the fixture has
// already sold. db/seed.ts fills the database from it, and the pages read the database. Only a
// showing on a day already gone is still looked up here, to say what played.

import { cinemas, type Cinema } from "./cinemas";
import { films, type Film } from "./films";
import { chance, soldSeats } from "./occupancy";
import { rooms, type RoomSize } from "./rooms";
import { priceFor, programmeFor } from "./schedule";

export type Showtime = {
  /** "broad-street-1218-2-1345": Broad Street, December 18, Screen 2, 1:45 pm. */
  id: string;
  cinema: Cinema;
  film: Film;
  /** ISO 8601 date. */
  date: string;
  /** 24-hour, "19:45". */
  time: string;
  screen: number;
  room: RoomSize;
  /** One seat, in cents. */
  price: number;
  /** Ids of the seats already sold, in the room's seat order. */
  taken: string[];
};

function shiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Every showing at a cinema on a day, built from head office's programme and the fixture's occupancy. */
export function showtimesAt(cinema: Cinema, date: string): Showtime[] {
  const cinemaIndex = cinemas.indexOf(cinema);
  return programmeFor(date).flatMap((slot) => {
    const film = films.find((candidate) => candidate.slug === slot.film);
    const size = cinema.screens[slot.screen - 1];
    if (!film || !size) return [];

    // Every cinema runs head office's programme a few minutes apart and sells it a little differently.
    const time = shiftTime(slot.time, (cinemaIndex % 3) * 5);
    const id = `${cinema.slug}-${date.slice(5).replace("-", "")}-${slot.screen}-${time.replace(":", "")}`;
    const drift = cinemaIndex === 0 ? 0 : (chance(`${id}/drift`) - 0.5) * 0.14;
    const sold = slot.sold >= 1 ? 1 : Math.min(0.98, Math.max(0.01, slot.sold + drift));

    const room = rooms[size];
    const taken = soldSeats(room, id, sold);
    return {
      id,
      cinema,
      film,
      date,
      time,
      screen: slot.screen,
      room: size,
      price: priceFor(time),
      taken: room.seats.filter((seat) => taken.has(seat.id)).map((seat) => seat.id),
    };
  });
}
