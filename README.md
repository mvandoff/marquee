# Marquee Cinemas: online seat booking

Online seat booking for Marquee Cinemas: a customer sees a showing, picks a seat, and books it — and the same seat is never sold twice.

Built with React Router (framework mode, server-side rendered) and TypeScript. Desktop-first for now (designed at 1440×900, in light and dark themes).

## Running it

Needs [Bun](https://bun.sh).

```bash
bun install
bun run dev
```

The app is then at `http://localhost:5173`.

| Script | What it does |
| --- | --- |
| `bun run dev` | Development server with hot reload |
| `bun run typecheck` | Generate route types and type-check |
| `bun run build` | Production build |
| `bun run start` | Serve the production build |

## Film data and images

The film details and the poster and backdrop images in `public/films` come from [The Movie Database (TMDB)](https://www.themoviedb.org). We use TMDB's images and film pages, not its API.

This product uses the TMDB API but is not endorsed or certified by TMDB.
