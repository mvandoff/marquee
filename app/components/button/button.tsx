import { Link, type LinkProps } from "react-router";

import "./button.css";

type Look = {
  /** "lit" is the one filled action on a page. "plain" is the outlined one beside it. */
  look?: "lit" | "plain";
  size?: "full" | "small";
  /** As wide as what holds it. */
  wide?: boolean;
};

function classes({ look = "lit", size = "full", wide = false }: Look, extra?: string): string {
  return [
    "button",
    look === "plain" && "button--plain",
    size === "small" && "button--small",
    wide && "button--wide",
    extra,
  ]
    .filter(Boolean)
    .join(" ");
}

/** An action that does something here: a real button. */
export function Button({
  look,
  size,
  wide,
  className,
  type = "button",
  ...props
}: Look & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type={type} className={classes({ look, size, wide }, className)} />;
}

/** An action that goes somewhere: a real link that looks the same. */
export function ButtonLink({ look, size, wide, className, ...props }: Look & LinkProps) {
  return <Link {...props} className={classes({ look, size, wide }, className)} />;
}
