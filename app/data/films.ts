// The ten films on Marquee Cinemas' screens the week of 13 December 2026.
// Details are checked against TMDB, Box Office Mojo and Wikipedia; artwork is from TMDB
// (see "Film data and images" in the README). Order: the 18 Dec openers first, then by
// domestic box-office rank for the 4-6 Dec weekend (the latest chart published).

export type FilmStatus = "now" | "opening";

export type Rating = "G" | "PG" | "PG-13" | "R" | "NR";

export type ImageSize = { width: number; height: number };

export type Film = {
  slug: string;
  title: string;
  year: number;
  /** US release date, ISO 8601. */
  releaseDate: string;
  /** "now" is already playing; "opening" opens on Friday 18 December 2026. */
  status: FilmStatus;
  rating: Rating;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  /** Top four billed. */
  cast: string[];
  tagline?: string;
  synopsis: string;
  /** Path under /public. */
  poster: string;
  backdrop: string;
  posterSize: ImageSize;
  backdropSize: ImageSize;
  /**
   * Where the screen's crop of the backdrop sits, as a CSS position. A screen is wider than the
   * backdrop, so only the height is cropped: the second value says how far down, 0% at the top.
   * Set it to keep faces and heads whole; without it, "center 28%".
   */
  backdropFocus?: string;
  /**
   * How strongly the screen's light is thrown, lights down: 1 as the picture is, more for a dark
   * picture and less for a bright one, so every screen lights the room about as much.
   */
  backdropGlow?: number;
  /**
   * The slice of the backdrop shown on the seat map's screen, a band several times wider than it is
   * tall, in fractions of the backdrop's height: where the slice starts and how much of the height
   * it takes, the same in every room, so a head that is whole in one room is whole in all; and
   * where across it is centred (0.5 by default). A wider room shows more of the width. Where a
   * room is too wide for that slice, the band takes as much height as the picture's width allows.
   * Set so that every head in the slice is whole.
   */
  planCrop: { top: number; height: number; centre?: number };
  /**
   * The light the screen throws on the seat map's front rows, lights down: one hue taken from the
   * picture, so the floor is washed in the film's colour without any of its shapes.
   */
  screenLight: string;
  tmdbId: number;
};

const posterSize: ImageSize = { width: 780, height: 1170 };
const backdropSize: ImageSize = { width: 1280, height: 720 };

export const films: Film[] = [
  {
    slug: "avengers-doomsday",
    title: "Avengers: Doomsday",
    year: 2026,
    releaseDate: "2026-12-18",
    status: "opening",
    rating: "PG-13",
    runtimeMinutes: 151,
    genres: ["Action", "Adventure", "Sci-Fi"],
    director: "Anthony Russo, Joe Russo",
    cast: ["Robert Downey Jr.", "Chris Evans", "Chris Hemsworth", "Pedro Pascal"],
    tagline: "Meet your doom.",
    synopsis:
      "Heroes from separate universes are pulled together to face a threat that puts every one of their worlds at risk, with Doctor Doom at the center of it.",
    poster: "/images/films/avengers-doomsday/poster.jpg",
    backdrop: "/images/films/avengers-doomsday/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    backdropGlow: 1.9,
    planCrop: { top: 0, height: 0.235, centre: 0.497 },
    screenLight: "#c58a3c",
    tmdbId: 1003596,
  },
  {
    slug: "dune-part-three",
    title: "Dune: Part Three",
    year: 2026,
    releaseDate: "2026-12-18",
    status: "opening",
    rating: "PG-13",
    runtimeMinutes: 151,
    genres: ["Sci-Fi", "Adventure", "Drama"],
    director: "Denis Villeneuve",
    cast: ["Timothée Chalamet", "Zendaya", "Jason Momoa", "Florence Pugh"],
    tagline: "The epic conclusion.",
    synopsis:
      "Years into his rule, Emperor Paul Atreides must answer for what his empire has become as old allies return and a conspiracy forms around Chani.",
    poster: "/images/films/dune-part-three/poster.jpg",
    backdrop: "/images/films/dune-part-three/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    backdropGlow: 0.75,
    planCrop: { top: 0.515, height: 0.16, centre: 0.26 },
    screenLight: "#c98c45",
    tmdbId: 1170608,
  },
  {
    slug: "the-hunger-games-sunrise-on-the-reaping",
    title: "The Hunger Games: Sunrise on the Reaping",
    year: 2026,
    releaseDate: "2026-11-20",
    status: "now",
    rating: "PG-13",
    runtimeMinutes: 158,
    genres: ["Action", "Adventure", "Sci-Fi"],
    director: "Francis Lawrence",
    cast: ["Joseph Zada", "Jesse Plemons", "Mckenna Grace", "Ralph Fiennes"],
    tagline: "Welcome to the Second Quarter Quell.",
    synopsis:
      "Young Haymitch Abernathy is sent into the fiftieth Hunger Games, in an arena rigged to be crueler than ever.",
    poster: "/images/films/the-hunger-games-sunrise-on-the-reaping/poster.jpg",
    backdrop: "/images/films/the-hunger-games-sunrise-on-the-reaping/backdrop.jpg",
    posterSize,
    backdropSize,
    planCrop: { top: 0.17, height: 0.55 },
    screenLight: "#b39a5c",
    tmdbId: 1300968,
  },
  {
    slug: "focker-in-law",
    title: "Focker In-Law",
    year: 2026,
    releaseDate: "2026-11-25",
    status: "now",
    rating: "PG-13",
    runtimeMinutes: 105,
    genres: ["Comedy"],
    director: "John Hamburg",
    cast: ["Ben Stiller", "Robert De Niro", "Ariana Grande", "Skyler Gisondo"],
    tagline: "Every family has its traditions.",
    synopsis:
      "Greg Focker's son plans to marry a former hostage negotiator, and Greg is stunned when his father-in-law Jack takes her side, upending the whole family again.",
    poster: "/images/films/focker-in-law/poster.jpg",
    backdrop: "/images/films/focker-in-law/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    backdropGlow: 1.5,
    planCrop: { top: 0.05, height: 0.36 },
    screenLight: "#b06c38",
    tmdbId: 1400336,
  },
  {
    slug: "violent-night-2",
    title: "Violent Night 2",
    year: 2026,
    releaseDate: "2026-12-04",
    status: "now",
    rating: "R",
    runtimeMinutes: 110,
    genres: ["Action", "Comedy"],
    director: "Tommy Wirkola",
    cast: ["David Harbour", "Jared Harris", "Daniela Melchior", "Kristen Bell"],
    tagline: "...and to all a good fight.",
    synopsis:
      "A Santa who has lost his magic joins forces with Mrs. Claus to protect a shopping mall from a gang of criminals before Christmas Eve runs out.",
    poster: "/images/films/violent-night-2/poster.jpg",
    backdrop: "/images/films/violent-night-2/backdrop.jpg",
    posterSize,
    backdropSize,
    planCrop: { top: 0.11, height: 0.43, centre: 0.6 },
    screenLight: "#4a6cc0",
    tmdbId: 1078446,
  },
  {
    slug: "hexed",
    title: "Hexed",
    year: 2026,
    releaseDate: "2026-11-25",
    status: "now",
    rating: "PG",
    runtimeMinutes: 103,
    genres: ["Animation", "Family", "Fantasy"],
    director: "Jason Hand, Fawn Veerasunthorn",
    cast: ["Hailee Steinfeld", "Rashida Jones", "Jodie Foster", "Walton Goggins"],
    tagline: "Something is happening to Billie...",
    synopsis:
      "A teenager named Billie finds she can do magic, and she and her wary mother are drawn into a hidden world of witches full of family secrets.",
    poster: "/images/films/hexed/poster.jpg",
    backdrop: "/images/films/hexed/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    planCrop: { top: 0.055, height: 0.43 },
    screenLight: "#3a86b8",
    tmdbId: 1538497,
  },
  {
    slug: "spider-man-brand-new-day",
    title: "Spider-Man: Brand New Day",
    year: 2026,
    releaseDate: "2026-07-31",
    status: "now",
    rating: "PG-13",
    runtimeMinutes: 145,
    genres: ["Action", "Adventure", "Sci-Fi"],
    director: "Destin Daniel Cretton",
    cast: ["Tom Holland", "Sadie Sink", "Tramell Tillman", "Zendaya"],
    tagline: "A brand new day starts now.",
    synopsis:
      "Peter Parker patrols the city alone, unknown to everyone he knew, while a physical change he cannot control and an unseen villain close in.",
    poster: "/images/films/spider-man-brand-new-day/poster.jpg",
    backdrop: "/images/films/spider-man-brand-new-day/backdrop.jpg",
    posterSize,
    backdropSize,
    planCrop: { top: 0.083, height: 0.43 },
    screenLight: "#bf4a3e",
    tmdbId: 969681,
  },
  {
    slug: "ebenezer",
    title: "Ebenezer",
    year: 2026,
    releaseDate: "2026-11-13",
    status: "now",
    rating: "PG-13",
    runtimeMinutes: 116,
    genres: ["Horror", "Fantasy"],
    director: "Ti West",
    cast: ["Johnny Depp", "Rupert Grint", "Daisy Ridley", "Ian McKellen"],
    synopsis:
      "Ti West's gothic take on A Christmas Carol: a miserly old man is haunted by his dead partner and three spirits, and gets one chance to change.",
    poster: "/images/films/ebenezer/poster.jpg",
    backdrop: "/images/films/ebenezer/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    planCrop: { top: 0.4, height: 0.43, centre: 0.6 },
    screenLight: "#b33a30",
    tmdbId: 1567605,
  },
  {
    slug: "elsinore",
    title: "Elsinore",
    year: 2026,
    releaseDate: "2026-11-20",
    status: "now",
    rating: "R",
    runtimeMinutes: 111,
    genres: ["Drama"],
    director: "Simon Stone",
    cast: ["Andrew Scott", "Olivia Colman", "Billie Piper", "Johnny Flynn"],
    tagline: "Live. Gloriously.",
    synopsis:
      "A gifted stage actor, Ian Charleson, faces terminal illness with humor and resilience, and becomes a source of encouragement to the people around him.",
    poster: "/images/films/elsinore/poster.jpg",
    backdrop: "/images/films/elsinore/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    planCrop: { top: 0, height: 0.55, centre: 0.45 },
    screenLight: "#a5824c",
    tmdbId: 1599230,
  },
  {
    slug: "paper-tiger",
    title: "Paper Tiger",
    year: 2026,
    releaseDate: "2026-11-13",
    status: "now",
    rating: "R",
    runtimeMinutes: 114,
    genres: ["Crime", "Drama", "Thriller"],
    director: "James Gray",
    cast: ["Adam Driver", "Miles Teller", "Scarlett Johansson", "Gavin Goudey"],
    tagline: "All debts are paid in blood.",
    synopsis:
      "In 1986 Queens, two brothers get tangled up in a scheme that looks too good to be true, and the people around them are drawn in too.",
    poster: "/images/films/paper-tiger/poster.jpg",
    backdrop: "/images/films/paper-tiger/backdrop.jpg",
    posterSize,
    backdropSize,
    backdropFocus: "center 0%",
    backdropGlow: 1.8,
    planCrop: { top: 0.06, height: 0.47, centre: 0.575 },
    screenLight: "#9c6a34",
    tmdbId: 1381273,
  },
];
