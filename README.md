# Marquee Cinemas: online seat booking

Live at [marquee.matthewvandoff.com](https://marquee.matthewvandoff.com). It is a demo on one small box. Its bookings are real rows in its database, shared by everyone who visits, so some seats may already be taken. The Terraform that builds it, and how it runs, are in [infra/README.md](infra/README.md).

Online seat booking for Marquee Cinemas: a customer sees a showing, picks a seat, and books it — and the same seat is never sold twice.

Built with React Router (framework mode, server-side rendered) and TypeScript. Desktop-first for now (designed at 1440×900, in light and dark themes).

## Running it

Needs [Bun](https://bun.sh) and PostgreSQL: the showings, their seats and every booking are in the database, so it comes first. [Database](#database) below says which server it uses. Serving the production build, `bun run start`, also needs [Node.js](https://nodejs.org) 22.22 or later: Node serves it, since Bun can't yet run React's server renderer in production mode.

```bash
bun install
bun run db:create
bun run db:migrate
bun run db:seed
bun run dev
```

The app is then at `http://localhost:5173`.

The seed has showings for 13 to 22 December 2026, and the week on sale is today and the six days after it. Today is the real date in New York (the cinemas' time zone) while that week fits in those days, which is 13 to 16 December 2026; on any other date it is Sunday 13 December 2026, so the site always opens on a full week. The server decides what today is, and the pages get it from it. To see a particular day, set `MARQUEE_TODAY`, as in `MARQUEE_TODAY=2026-12-15 bun run dev`: it follows the same rule, so a date whose week runs past the 22nd gives the 13th. The tests set it to 2026-12-13. A hold's ten minutes run on the database's real clock all the same.

| Script | What it does |
| --- | --- |
| `bun run dev` | Development server with hot reload |
| `bun run typecheck` | Generate route types and type-check |
| `bun run build` | Production build |
| `bun run start` | Serve the production build on Node with `server.js`, at `http://localhost:3000` (or `PORT` and `HOST`) |
| `bun test` | Run the tests, against the `marquee_test` database |
| `bun run db:create` | Create the `marquee` and `marquee_test` databases, if they aren't there |
| `bun run db:migrate` | Bring the schema up to date |
| `bun run db:seed` | Empty the tables and fill them with showings for 13 to 22 December 2026 at all 8 cinemas |
| `bun run db:reset` | Drop every table, then migrate and seed |

In production, `server.js` sits behind a proxy on the same machine that ends TLS, such as Caddy. It trusts the proxy's `X-Forwarded-Proto` only from loopback, so a request that came over HTTPS is treated as one, its cookies are Secure, and its forms pass React Router's check that a post comes from the site's own origin.

## Database

Needs PostgreSQL 14 or later. With nothing configured, it is the server on `localhost:5432`, as your own user with no password, which is how [Postgres.app](https://postgresapp.com) runs as installed. For another server, copy `.env.example` to `.env` and change the URLs in it.

```bash
bun run db:create
bun run db:migrate
bun run db:seed
```

Each of the three is safe to run again. The schema is the SQL in `db/migrations`, and the seed takes a few seconds. Seeding starts over: it empties the tables, bookings made since included, and writes the same rows whatever the date.

A hosted server, such as Amazon RDS, takes only connections over TLS. The URL says so itself, naming the certificate authority to check the server against:

```bash
DATABASE_URL='postgres://marquee:password@marquee.abc123.us-east-1.rds.amazonaws.com:5432/marquee?sslmode=verify-full&sslrootcert=/path/to/global-bundle.pem'
```

`sslmode=verify-full` checks that the server's certificate comes from that authority and names the host. For RDS, `sslrootcert` is Amazon's bundle, [global-bundle.pem](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem), saved where the app can read it. In a shell, quote the URL, for its `&`; in `.env` it needs no quotes. A password with characters like `@`, `/` or `#` in it needs them percent-encoded.

`bun run dev`, the `db:` scripts and the tests read `.env`. `bun run start` does not: give it the variable itself, as in `DATABASE_URL=postgres://… bun run start`.

The tests need only `db:create`: they build their own schema in `marquee_test` and empty it as they go. They refuse to run against a database whose name doesn't end in `_test`.

## The API

The booking service is also a JSON API under `/v1`, for a program rather than a person: a kiosk, a box office till, a partner's app. It is the same service the pages use, so between them the site and the API can't sell a seat twice either.

| Endpoint | What it does |
| --- | --- |
| `GET /v1/showtimes/:id` | A showing: its cinema, film, date, time, screen, room and seat price |
| `GET /v1/showtimes/:id/seats` | The showing's room in brief, and which seats are free and which are taken right now |
| `POST /v1/bookings` | Holds seats for ten minutes, all of them or none |
| `GET /v1/bookings/:id` | A booking as it stands |
| `POST /v1/bookings/:id/confirm` | Pays for a hold, and the seats are sold |
| `POST /v1/bookings/:id/cancel` | Gives a hold up, and its seats are back on sale at once |

A showing's id is the one in its page's address, like `broad-street-1218-2-1345`. A booking's id is all it takes to read, pay for or cancel the booking, as on the site. A booking's `status` is the database's word for it: `Held`, `Confirmed`, `Cancelled` or `Expired`. A hold is `Expired` the moment its time runs out.

Hold two seats:

```bash
curl -X POST http://localhost:5173/v1/bookings \
  -H 'Content-Type: application/json' \
  -d '{"showtimeId": "broad-street-1218-2-1345", "seats": ["E5", "E6"]}'
```

```json
201 Created
Location: /v1/bookings/0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40

{
  "bookingId": "0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40",
  "showtimeId": "broad-street-1218-2-1345",
  "status": "Held",
  "seats": ["E5", "E6"],
  "totalCents": 2500,
  "heldUntil": "2026-12-13T19:10:00.000Z",
  "secondsLeft": 600
}
```

Pay for them before the hold runs out:

```bash
curl -X POST http://localhost:5173/v1/bookings/0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40/confirm \
  -H 'Content-Type: application/json' \
  -d '{"name": "Alex Morgan", "email": "alex@example.com", "card": "4242 4242 4242 4242", "expiry": "08/28", "securityCode": "123"}'
```

```json
200 OK

{
  "bookingId": "0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40",
  "code": "MQ9C-4HTW",
  "status": "Confirmed",
  "showtimeId": "broad-street-1218-2-1345",
  "seats": ["E5", "E6"],
  "paidCents": 2500,
  "bookedAt": "2026-12-13T19:02:41.512Z"
}
```

Or give them up:

```bash
curl -X POST http://localhost:5173/v1/bookings/0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40/cancel
```

```json
200 OK

{
  "bookingId": "0b9d6c52-4f1e-4c8a-9d3e-2a7b1c5e8f40",
  "showtimeId": "broad-street-1218-2-1345",
  "status": "Cancelled",
  "seats": ["E5", "E6"]
}
```

Every error has the same shape: `error`, a code to match on, `message`, a sentence to show, and anything that says more. Asking for a seat someone else has, here E7 and F8 at the same showing, where the seeded booking MQ7F-3K92 owns F8:

```json
409 Conflict

{ "error": "seats-taken", "message": "F8 is taken. Nothing was held.", "taken": ["F8"], "kept": ["E7"] }
```

| Status | When |
| --- | --- |
| `200 OK` | A read, a payment or a cancellation went through. Cancelling a hold already cancelled says so again. |
| `201 Created` | The seats are held. `Location` is the booking. |
| `400 Bad Request` | The body isn't JSON or isn't the shape asked for (`bad-request`); no seats, seats the room doesn't have, or more than 8 (`invalid-seats`, `too-many-seats`); the payment details have mistakes (`invalid-payment`, with `errors` by field). |
| `404 Not Found` | No showing that can be booked or no booking has that id, or the API has nothing at the address (`not-found`). |
| `405 Method Not Allowed` | The address doesn't take that method (`method-not-allowed`). `Allow` says which it does. |
| `409 Conflict` | A seat is taken (`seats-taken`); the hold ran out (`hold-expired`) or was cancelled (`hold-cancelled`); the booking is already paid for (`already-confirmed`, with its `code`). |
| `500 Internal Server Error` | Something went wrong on the server's side (`server-error`). Any address can answer with it. |

## Film data and images

The film details and the poster and backdrop images in `public/images/films` come from [The Movie Database (TMDB)](https://www.themoviedb.org). We use TMDB's images and film pages, not its API.

This product uses the TMDB API but is not endorsed or certified by TMDB.
