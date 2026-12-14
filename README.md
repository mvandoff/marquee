# Marquee Cinemas: online seat booking

Online seat booking for Marquee Cinemas: a customer sees a showing, picks a seat, and books it — and the same seat is never sold twice.

Built with React Router (framework mode, server-side rendered) and TypeScript. Desktop-first for now (designed at 1440×900, in light and dark themes).

## Running it

Needs [Bun](https://bun.sh) and PostgreSQL: the showings, their seats and every booking are in the database, so it comes first. [Database](#database) below says which server it uses.

```bash
bun install
bun run db:create
bun run db:migrate
bun run db:seed
bun run dev
```

The app is then at `http://localhost:5173`.

| Script | What it does |
| --- | --- |
| `bun run dev` | Development server with hot reload |
| `bun run typecheck` | Generate route types and type-check |
| `bun run build` | Production build |
| `bun run start` | Serve the production build |
| `bun test` | Run the tests, against the `marquee_test` database |
| `bun run db:create` | Create the `marquee` and `marquee_test` databases, if they aren't there |
| `bun run db:migrate` | Bring the schema up to date |
| `bun run db:seed` | Empty the tables and fill them with a week of showings at all 8 cinemas |
| `bun run db:reset` | Drop every table, then migrate and seed |

## Database

Needs PostgreSQL 14 or later. With nothing configured, it is the server on `localhost:5432`, as your own user with no password, which is how [Postgres.app](https://postgresapp.com) runs as installed. For another server, copy `.env.example` to `.env` and change the URLs in it.

```bash
bun run db:create
bun run db:migrate
bun run db:seed
```

Each of the three is safe to run again. The schema is the SQL in `db/migrations`, and the seed takes a second or two. Seeding starts the week over: it empties the tables, bookings made since included.

`bun run dev`, the `db:` scripts and the tests read `.env`. `bun run start` does not: give it the variable itself, as in `DATABASE_URL=postgres://… bun run start`.

The tests need only `db:create`: they build their own schema in `marquee_test` and empty it as they go. They refuse to run against a database whose name doesn't end in `_test`.

## Film data and images

The film details and the poster and backdrop images in `public/films` come from [The Movie Database (TMDB)](https://www.themoviedb.org). We use TMDB's images and film pages, not its API.

This product uses the TMDB API but is not endorsed or certified by TMDB.
