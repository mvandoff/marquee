// Bookings that have been paid for: what a ticket is drawn from. Invented for the fixture.
//
// The stub never writes, so a booking here does not take its seats out of the showing: the
// seat picker for the same showing still offers them. The real service would not.

export type BookingRecord = {
  /** What the customer quotes and the door scans. Capitals, digits and one hyphen. */
  code: string;
  /** The id of the showing. */
  showing: string;
  /** Seat ids, as they sit in the row. */
  seats: string[];
  name: string;
  email: string;
  /** What was charged, in cents. */
  paid: number;
  /** Last four digits of the card. */
  cardEnding: string;
  /** When it was booked, ISO 8601, cinema's local time. */
  bookedAt: string;
};

export const bookings: BookingRecord[] = [
  {
    // The booking the picker's and the checkout's examples lead to: opening day, a matinee.
    code: "MQ7F-3K92",
    showing: "broad-street-1218-2-1345",
    seats: ["F7", "F8"],
    name: "Alex Morgan",
    email: "alex.morgan@example.com",
    paid: 2500,
    cardEnding: "4242",
    bookedAt: "2026-12-13T10:41:00",
  },
  {
    // A wheelchair space and its companion seat, in a small room on a quiet weekday evening.
    code: "MQ2W-8C41",
    showing: "broad-street-1215-7-1745",
    seats: ["H3", "H4"],
    name: "Priya Raman",
    email: "priya.raman@example.com",
    paid: 3300,
    cardEnding: "0005",
    bookedAt: "2026-12-12T19:05:00",
  },
];

/** The booking the stub's checkout always ends in, whatever was entered. */
export const EXAMPLE_BOOKING = bookings[0];
