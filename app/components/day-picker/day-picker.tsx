import { Link } from "react-router";

import { dayOfMonth, shortWeekday } from "~/booking/format";
import "./day-picker.css";

/** A day as the row of seats shows it. The page decides where each goes and what is written under it. */
export type PickerDay = {
  date: string;
  isToday: boolean;
  /** Where choosing it goes, or null when there is nothing to choose that day: its seat is drawn empty. */
  to: string | null;
  /** What is worth knowing about the day, written under its seat. */
  note?: string | null;
  /** What is new that day ("2 new films"), hung from its seat on a stem, where a note would be written. */
  sign?: string | null;
  /** The day in words for a screen reader: "Friday, December 18, 9 showings". */
  label: string;
};

/**
 * The seven days a customer can book, today first, as a row of seats. The chosen day, if the page
 * has one, is lit; a day with nothing to choose is a seat with no back edge, not a link.
 */
export function DayPicker({
  days,
  date,
  label = "Day",
  keepScroll = false,
}: {
  days: PickerDay[];
  date?: string;
  label?: string;
  /** Keep the page where it is when a day is chosen, as Now showing does from one day to the next. */
  keepScroll?: boolean;
}) {
  return (
    <nav className="day-picker" aria-label={label}>
      <ol className="day-picker__days">
        {days.map((day) => {
          const contents = (
            <>
              <span className="day-picker__weekday" aria-hidden="true">
                {day.isToday ? "Today" : shortWeekday(day.date)}
              </span>
              <span className="day-picker__date" aria-hidden="true">
                {dayOfMonth(day.date)}
              </span>
              {day.sign ? (
                <span className="day-picker__sign" aria-hidden="true">
                  <span className="day-picker__sign-words">{day.sign}</span>
                </span>
              ) : (
                <span className="day-picker__note" aria-hidden="true">
                  {day.note}
                </span>
              )}
            </>
          );
          return (
            <li key={day.date}>
              {day.to ? (
                <Link
                  className="day-picker__day"
                  to={day.to}
                  aria-current={day.date === date ? "page" : undefined}
                  aria-label={day.label}
                  preventScrollReset={keepScroll}
                >
                  {contents}
                </Link>
              ) : (
                <span className="day-picker__day day-picker__day--none">
                  {contents}
                  <span className="visually-hidden">{day.label}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
