// How dates, times and money are written for a customer. Hand-rolled over Intl so the server
// and the browser always agree, whatever the locale or time zone of either.

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parts(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  return {
    weekday: weekdays[date.getUTCDay()],
    month: months[date.getUTCMonth()],
    day: date.getUTCDate(),
  };
}

/** "Friday, December 18" */
export function longDate(iso: string): string {
  const { weekday, month, day } = parts(iso);
  return `${weekday}, ${month} ${day}`;
}

/** "Friday" */
export function weekdayName(iso: string): string {
  return parts(iso).weekday;
}

/** "Fri" */
export function shortWeekday(iso: string): string {
  return parts(iso).weekday.slice(0, 3);
}

/** "December 18", the date without its weekday, from an ISO date or date and time. */
export function monthDay(iso: string): string {
  const { month, day } = parts(iso.slice(0, 10));
  return `${month} ${day}`;
}

export function dayOfMonth(iso: string): number {
  return parts(iso).day;
}

/** "19:45" becomes "7:45 pm", with a space that never breaks the time across two lines. */
export function clockTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const hour = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

/** "16:00" becomes "4 pm", and "16:30" "4:30 pm": a time said in passing. */
export function shortClockTime(time: string): string {
  return clockTime(time).replace(":00", "");
}

/** The time a showing that starts at `time` lets out, "10:16 pm". */
export function endTime(time: string, runtimeMinutes: number): string {
  const [hours, minutes] = time.split(":").map(Number);
  const total = (hours * 60 + minutes + runtimeMinutes) % (24 * 60);
  return clockTime(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`);
}

/** 151 becomes "2 h 31 min". */
export function runtime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** 1650 becomes "$16.50". */
export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** ["F7", "F8", "F9"] becomes "F7, F8 and F9". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** 581 seconds becomes "9:41": the time left on a hold. */
export function countdown(seconds: number): string {
  const left = Math.max(0, Math.round(seconds));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

/**
 * What a seat costs at a set of showings, said once under them: "Seats are $12.50 before 4 pm,
 * $16.50 from 4 pm.", or "Seats are $12.50 at every showing." when they all cost the same.
 */
export function seatPrices(
  charged: number[],
  { matinee, evening, eveningFrom }: { matinee: number; evening: number; eveningFrom: string },
): string {
  const distinct = new Set(charged);
  if (distinct.size === 1) return `Seats are ${money([...distinct][0])} at every showing.`;
  const from = shortClockTime(eveningFrom).replace(" ", " ");
  return `Seats are ${money(matinee)} before ${from}, ${money(evening)} from ${from}.`;
}
