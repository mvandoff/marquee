import { code39 } from "~/booking/code39";
import "./bar-code.css";

/**
 * A booking code written so the code itself can't be misread: every zero carries a slash, so
 * "0" is never taken for "O" (the family has no slashed zero of its own).
 */
export function BookingCode({ code, className }: { code: string; className?: string }) {
  return (
    <span className={["booking-code", className].filter(Boolean).join(" ")}>
      {[...code].map((character, index) =>
        character === "0" ? (
          <span key={index} className="booking-code__zero">
            0
          </span>
        ) : (
          character
        ),
      )}
    </span>
  );
}

/**
 * The booking code as the door scans it: Code 39, on a plate of its own, dark bars on a light
 * ground in either theme, as a printed ticket has them, with the code written under the bars.
 * Drawn in whole pixels, 2 for a narrow element and 5 for a wide one, so every bar is crisp;
 * the plate's padding is the quiet zone the scanner needs either side. The plate fills the width
 * it is given, the bars on its left padding (the quiet zone at least ten narrow bars each side),
 * the code centred under the bars.
 */
export function BarCode({ code }: { code: string }) {
  const { bars, width } = code39(code, { quiet: 0 });
  const height = 80;
  return (
    <figure className="bar-code">
      <svg
        className="bar-code__bars"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        shapeRendering="crispEdges"
        role="img"
        aria-label={`Bar code for ${code}`}
      >
        <path d={bars.map((bar) => `M${bar.x} 0h${bar.width}v${height}h${-bar.width}Z`).join("")} />
      </svg>
      <figcaption className="bar-code__code" style={{ inlineSize: width }}>
        <BookingCode code={code} />
      </figcaption>
    </figure>
  );
}
