-- Showings, bookings, and the seats each booking claims.
--
-- Cinemas, films and room plans are the app's own data (app/data), so cinema_id, film_slug, room
-- and seat_id name things defined there rather than rows here.

CREATE TABLE showtimes (
  -- The id in the showing's address: 'broad-street-1218-2-1345'.
  id          text PRIMARY KEY,
  cinema_id   text NOT NULL,
  film_slug   text NOT NULL,
  -- The cinema's own date and time of day.
  date        date NOT NULL,
  time        time NOT NULL,
  screen      smallint NOT NULL CHECK (screen >= 1),
  room        text NOT NULL CHECK (room IN ('large', 'medium', 'small')),
  price_cents integer NOT NULL CHECK (price_cents >= 0),

  -- One showing on a screen at a time. Its index also finds a cinema's day of showings.
  CONSTRAINT showtimes_one_per_screen UNIQUE (cinema_id, date, screen, time)
);

-- A booking starts as a hold on its seats while the customer pays. Paying confirms it; the hold
-- running out expires it; the customer leaving checkout cancels it.
CREATE TABLE bookings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  showtime_id text NOT NULL REFERENCES showtimes (id),
  -- What the customer quotes at the door: 'MQ7F-3K92'. Given when the booking is confirmed.
  code        text UNIQUE,
  status      text NOT NULL CHECK (status IN ('Held', 'Confirmed', 'Expired', 'Cancelled')),
  held_until  timestamptz,
  name        text,
  email       text,
  paid_cents  integer CHECK (paid_cents >= 0),
  card_ending text CHECK (card_ending ~ '^[0-9]{4}$'),
  booked_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT bookings_held_has_an_end CHECK (status <> 'Held' OR held_until IS NOT NULL),
  CONSTRAINT bookings_confirmed_is_complete CHECK (
    status <> 'Confirmed'
    OR (code IS NOT NULL AND name IS NOT NULL AND email IS NOT NULL
        AND paid_cents IS NOT NULL AND card_ending IS NOT NULL AND booked_at IS NOT NULL)
  ),
  -- So a seat's row can point at its booking and that booking's showing together.
  CONSTRAINT bookings_id_and_showtime UNIQUE (id, showtime_id)
);

-- The holds on a showing, for expiring the ones that have run out.
CREATE INDEX bookings_held ON bookings (showtime_id, held_until) WHERE status = 'Held';

-- One row for each time a seat of a showing is claimed. A row that is Held or Confirmed has the
-- seat; one that is Expired or Cancelled is the record of a hold that ended.
CREATE TABLE showtime_seats (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  showtime_id text NOT NULL REFERENCES showtimes (id),
  -- Row letter and seat number in the room's plan: 'F7'.
  seat_id     text NOT NULL CHECK (seat_id ~ '^[A-Z][0-9]{1,2}$'),
  -- The booking the seat belongs to. None for a seat sold at the box office, before or beside online booking.
  booking_id  uuid,
  status      text NOT NULL CHECK (status IN ('Held', 'Confirmed', 'Expired', 'Cancelled')),
  held_until  timestamptz,

  -- A booking's seats are seats of the booking's own showing.
  CONSTRAINT showtime_seats_booking FOREIGN KEY (booking_id, showtime_id) REFERENCES bookings (id, showtime_id),
  CONSTRAINT showtime_seats_held_has_an_end CHECK (status <> 'Held' OR held_until IS NOT NULL),
  CONSTRAINT showtime_seats_box_office_is_sold CHECK (booking_id IS NOT NULL OR status = 'Confirmed')
);

-- The guarantee: a seat of a showing is held or sold at most once at any moment. Two buyers who
-- claim the same seat at the same instant both try to insert a row here, and the database lets
-- exactly one of them in, whatever the code above it does. Rows for holds that have ended are
-- outside the index, so the seat can be claimed again. It also serves "which seats of this
-- showing are taken".
CREATE UNIQUE INDEX showtime_seats_one_active
  ON showtime_seats (showtime_id, seat_id)
  WHERE status IN ('Held', 'Confirmed');

-- A booking's seats. Seats sold at the box office have no booking, and stay out of it.
CREATE INDEX showtime_seats_by_booking ON showtime_seats (booking_id) WHERE booking_id IS NOT NULL;
