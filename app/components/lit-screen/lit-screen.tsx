import type { Film } from "~/data/films";
import "./lit-screen.css";

/**
 * A film on the screen: its backdrop cropped to the width of a cinema picture, and behind it
 * the light the picture throws into the room. The glow is the same image, so it is always the
 * film's own colour.
 */
export function LitScreen({ film, eager = false }: { film: Film; eager?: boolean }) {
  return (
    <div
      className="lit-screen"
      style={film.backdropGlow ? ({ "--glow": film.backdropGlow } as React.CSSProperties) : undefined}
    >
      <div className="lit-screen__glow" aria-hidden="true">
        <img src={film.backdrop} alt="" loading="lazy" />
      </div>
      <img
        className="lit-screen__picture"
        src={film.backdrop}
        alt=""
        width={film.backdropSize.width}
        height={film.backdropSize.height}
        loading={eager ? "eager" : "lazy"}
        style={film.backdropFocus ? { objectPosition: film.backdropFocus } : undefined}
      />
    </div>
  );
}
