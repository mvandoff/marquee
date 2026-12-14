import "./site-footer.css";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>Marquee Cinemas, eight locations across Virginia.</p>
      <p>
        Film details and artwork come from{" "}
        <a href="https://www.themoviedb.org">The Movie Database (TMDB)</a>. This product uses the
        TMDB API but is not endorsed or certified by TMDB.
      </p>
    </footer>
  );
}
