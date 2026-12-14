# Marquee Cinemas

Online seat booking for Marquee Cinemas. Customers browse showings, pick seats, and book them.

Live demo: [marquee.matthewvandoff.com](https://marquee.matthewvandoff.com) (shared database, so some seats may already be taken). Terraform and deployment details are in [infra/README.md](infra/README.md).

Built with React Router (framework mode, SSR), TypeScript, and PostgreSQL. Desktop-first (designed at 1440×900, light and dark themes).

## Getting started

Requires [Bun](https://bun.sh) and PostgreSQL 14+. Running the production server (`bun run start`) also requires [Node.js](https://nodejs.org) 22.22+, since Bun doesn't yet support React's production server renderer.

```bash
bun install
bun run db:create
bun run db:migrate
bun run db:seed
bun run dev
```

Open `http://localhost:5173`.

By default, the app connects to PostgreSQL on `localhost:5432` as your OS user with no password (matching a default [Postgres.app](https://postgresapp.com) setup). To use another database (including a TLS-only host like RDS), copy `.env.example` to `.env` and update `DATABASE_URL` and `TEST_DATABASE_URL`. `bun run start` doesn't load `.env`, so pass `DATABASE_URL` in the environment when running it.

### Seed data and dates

`db:seed` wipes all tables and loads showings across 8 cinemas for Dec 13–22, 2026. The app displays a 7-day window starting from today in `America/New_York`, falling back to Dec 13, 2026 whenever that window wouldn't fit inside Dec 13–22. Override the date with `MARQUEE_TODAY=2026-12-15 bun run dev` (hold timers still use the real database clock).

### Scripts

| Script | Description |
| --- | --- |
| `bun run dev` | Dev server with hot reload (`http://localhost:5173`) |
| `bun run typecheck` | Generate route types and run `tsc` |
| `bun run build` | Production build |
| `bun run start` | Serve the production build on Node (`http://localhost:3000`, or `PORT` / `HOST`) |
| `bun test` | Run tests against `marquee_test` |
| `bun run db:create` | Create `marquee` and `marquee_test` if missing |
| `bun run db:migrate` | Run SQL migrations in `db/migrations` |
| `bun run db:seed` | Wipe and re-seed all tables |
| `bun run db:reset` | Drop all tables, migrate, and seed |

Tests only need `db:create`; they manage their own schema in `marquee_test` and refuse to run unless the database name ends in `_test`.

In production behind a local reverse proxy (such as Caddy), `server.js` trusts `X-Forwarded-Proto` from loopback so HTTPS requests get Secure cookies and pass React Router's origin checks.

## JSON API

The booking service is also exposed as a JSON API under `/v1`. The web app and API share the same transactional layer, so seats can't be double-booked across them.

| Endpoint | Description |
| --- | --- |
| `GET /v1/showtimes/:id` | Showtime metadata (cinema, film, date, time, screen, price) |
| `GET /v1/showtimes/:id/seats` | Room layout summary and current seat availability |
| `POST /v1/bookings` | Hold up to 8 seats for 10 minutes (all-or-nothing) |
| `GET /v1/bookings/:id` | Current booking state (`Held`, `Confirmed`, `Cancelled`, or `Expired`) |
| `POST /v1/bookings/:id/confirm` | Pay for a hold and confirm the booking |
| `POST /v1/bookings/:id/cancel` | Release a hold immediately (idempotent) |

Showtime IDs match the page URLs (e.g. `broad-street-1218-2-1345`).

```bash
# Hold seats (returns 201 with bookingId and heldUntil)
curl -X POST http://localhost:5173/v1/bookings \
  -H 'Content-Type: application/json' \
  -d '{"showtimeId": "broad-street-1218-2-1345", "seats": ["E5", "E6"]}'

# Confirm before the 10-minute hold expires (returns 200 with confirmation code)
curl -X POST http://localhost:5173/v1/bookings/<bookingId>/confirm \
  -H 'Content-Type: application/json' \
  -d '{"name": "Alex Morgan", "email": "alex@example.com", "card": "4242 4242 4242 4242", "expiry": "08/28", "securityCode": "123"}'

# Or release the hold
curl -X POST http://localhost:5173/v1/bookings/<bookingId>/cancel
```

Errors return `{ "error": "<code>", "message": "<text>" }` along with any extra context (for example, `409` on taken seats returns `{ "error": "seats-taken", "message": "...", "taken": ["F8"], "kept": ["E7"] }`):

- `400`: malformed JSON (`bad-request`), invalid/excess seats (`invalid-seats`, `too-many-seats`), or invalid payment fields (`invalid-payment` with `errors`)
- `404`: unknown showtime, booking, or route (`not-found`)
- `405`: unsupported method (`method-not-allowed`, with `Allow` header)
- `409`: seat taken (`seats-taken`), hold expired/cancelled (`hold-expired`, `hold-cancelled`), or already paid (`already-confirmed`, with `code`)

## Credits

Film metadata, posters, and backdrops in `public/images/films` come from [The Movie Database (TMDB)](https://www.themoviedb.org).

This product uses the TMDB API but is not endorsed or certified by TMDB.
