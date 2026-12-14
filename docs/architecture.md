# Marquee Cinemas Architecture

## High Level Design

I used React Router in framework mode and Postgres. The app uses React Router’s built-in loaders and actions for the backend, backed by plain booking modules and a standard REST API contract under `/v1`. That keeps things simple now while making it straightforward to extract the backend into a separate service if we ever want to scale it independently. Cinemas, films, and room layouts are kept as static in-app data for the demo.

![Architecture diagram: tables, statuses, and the client, server, and Postgres flow](https://raw.githubusercontent.com/mvandoff/marquee/main/docs/architecture.png)

## Back of the Envelope Estimation

- **Scale:** 8 locations × 8 screens = 64 screens (~8,500 seats, ~320 showings/day).
- **Peak writes (opening night):** Even if 4 prime 210-seat showings per location (~6,700 seats, ~2,500 bookings) sell out in 3 minutes, that’s ~15 bookings/sec, or ~150–300 write tx/sec at peak with 5–10× contention retries.
- **Storage:** ~320 showings/day → a few million seat rows (~1–2 GB/year).

One Postgres primary (with Multi-AZ failover for availability) is plenty for this write volume. Scaling for Friday spikes just takes a CDN for posters and cached listings, autoscaled stateless app servers behind a load balancer, and connection pooling (PgBouncer / RDS Proxy) so app bursts don’t exhaust DB connections.

## API Endpoints

| Method | Endpoint                   | Description                                                            |
| ------ | -------------------------- | ---------------------------------------------------------------------- |
| `GET`  | `/v1/showtimes/:id`        | Showtime metadata (cinema, film, date, time, screen, price)            |
| `GET`  | `/v1/showtimes/:id/seats`  | Room layout summary and current seat availability                      |
| `POST` | `/v1/bookings`             | Hold up to 8 seats for 10 minutes (all-or-nothing)                     |
| `GET`  | `/v1/bookings/:id`         | Current booking state (`Held`, `Confirmed`, `Cancelled`, or `Expired`) |
| `POST` | `/v1/bookings/:id/confirm` | Pay for an active hold and confirm the booking                         |
| `POST` | `/v1/bookings/:id/cancel`  | Release an active hold immediately (idempotent)                        |

Errors follow a consistent JSON shape (`{ error, message, ... }`), including `409 seats-taken` with the specific `taken` and `kept` seats.

## How I Solved the Booking Problem

Two Postgres guarantees work together so a seat for a showing can never be sold twice:

1. **A partial unique index on `showtime_seats`** (`(showtime_id, seat_id) WHERE status IN ('Held', 'Confirmed')`) makes it impossible at the database level for two active bookings to hold or confirm the same seat.
2. **A per-showing row lock (`SELECT ... FOR UPDATE` on `showtimes`)** serializes hold attempts for the same showing inside a single transaction. That ensures multi-seat requests are all-or-nothing, prevents deadlocks on overlapping seat selections, and keeps busy showings from blocking quiet ones.

A server-enforced 10-minute hold (tracked using Postgres’s clock via `held_until`) gives customers time to check out without losing their seats. If they don’t finish in time, the hold expires and the seats go back on sale.

## How It Works

When a user starts checkout, a new row is created in `bookings` with status `Held`, along with one `Held` row per seat in `showtime_seats`. `seat_id` references static room and seat definitions in the app rather than a separate DB table.

Using `held_until` and a `CHECK`-constrained `status` column, holds expire lazily with no cron or background worker: availability reads filter on `status = 'Confirmed' OR held_until > now()`, so expired holds stop blocking seats immediately, and the next hold attempt on that showing updates expired rows to `Expired` to clear the unique index.

## Assumptions & Trade-Offs

- **Unauthenticated holds:** Allowing anonymous holds (in the UI or API) keeps checkout frictionless, but leaves the door open for seat-hoarding abuse.
- **Lazy expiration state:** The database scheme for expiring holds doesn’t always leave the database in a state that reflects the truth.
  When a hold expires, its `bookings` and `showtime_seats` rows stay marked `Held` until the next hold attempt on that showing updates them to `Expired`. App reads are still accurate (they check `held_until > now()`), but raw DB queries or reporting can’t rely on `status` alone.
- **Single timezone & booking limits:** All 8 locations are assumed to share one timezone (`America/New_York`), and bookings are capped at 8 seats with a 10-minute hold window.

## What’s Missing / What I’d Do Next

- **Abuse Prevention:** Rate limiting, bot protection, and per-session hold caps so a bad actor can’t deny service by repeatedly holding every seat.
- **Real-Time UI Updates:** Right now seat availability only updates on reload or conflict; polling, SSE, or WebSockets would reflect taken seats live.
- **Production Essentials:** Real payment processing (e.g., Stripe with idempotency keys and webhooks), customer accounts, transactional ticket emails, and an admin/box-office panel so staff sales go through the same inventory system.

## Questions for Marcus & Dana

1. **Hold window & seat cap:** Are a 10-minute hold and 8-seat max right for big opening nights, or should holds shorten under heavy demand?
2. **Box office & phone sales:** Will staff still sell tickets alongside online booking, and do we need to integrate with an existing POS or build a staff portal?
3. **Refunds & seat swaps:** Should customers be able to cancel or change confirmed tickets online, or keep that box-office only?
4. **Customer accounts:** Should booking stay guest-only for speed, or do they want accounts (optional or required) for saved details, ticket history, and curbing hold abuse?
