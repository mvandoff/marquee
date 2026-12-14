import { Link } from "react-router";

import { clockTime } from "~/booking/format";
import { showingPath } from "~/booking/paths";
import type { ShowingSummary } from "~/booking/showings";
import { HousePlan, planHeight } from "~/components/house-plan/house-plan";
import { rooms } from "~/data/rooms";
import "./showtimes.css";

function seatsLeft(showing: ShowingSummary): string {
  if (showing.status === "sold-out") return "Sold out";
  if (showing.status === "few") return `${showing.seatsLeft} left`;
  return `${showing.seatsLeft} free`;
}

function Showtime({ showing }: { showing: ShowingSummary }) {
  const soldOut = showing.status === "sold-out";
  const contents = (
    <>
      <span className="showtimes__clock">{clockTime(showing.time)}</span>
      <span className="showtimes__facts">
        <span className="showtimes__left">{seatsLeft(showing)}</span>
        <span className="showtimes__screen">Screen {showing.screen}</span>
      </span>
      <HousePlan room={rooms[showing.room]} isSold={(_, index) => showing.sold[index] === "1"} />
    </>
  );

  // A sold-out showing stays on the bill, so nobody wonders where the 7:45 went, but it isn't a link.
  if (soldOut) {
    return (
      <span className="showtimes__time" data-status="sold-out">
        {contents}
      </span>
    );
  }
  return (
    <Link className="showtimes__time" data-status={showing.status} to={showingPath(showing.id)}>
      {contents}
    </Link>
  );
}

/**
 * The depth of the largest room among these showings, in pixels. Every showtime on a page keeps
 * this much room under its caption, so rows of showtimes line up wherever they sit.
 */
export function roomFloor(showings: ShowingSummary[]): number {
  return Math.max(0, ...showings.map((showing) => planHeight(rooms[showing.room])));
}

/** A film's showings for a day. Each is the room it plays in, drawn as full as it is now. */
export function Showtimes({ showings, label }: { showings: ShowingSummary[]; label: string }) {
  return (
    <ul className="showtimes" aria-label={label}>
      {showings.map((showing) => (
        <li key={showing.id}>
          <Showtime showing={showing} />
        </li>
      ))}
    </ul>
  );
}
