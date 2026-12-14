import { Link, type LinkProps } from "react-router";

import "./text-link.css";

/** A link in or under a line of words. */
export function TextLink({ className, ...props }: LinkProps) {
  return <Link {...props} className={className ? `text-link ${className}` : "text-link"} />;
}

function Chevron() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M7.5 2.5 4 6l3.5 3.5" />
    </svg>
  );
}

/** The way back to the page this one came from, at the top of a page. */
export function BackLink({ children, ...props }: LinkProps) {
  return (
    <Link {...props} className="text-link text-link--back">
      <Chevron />
      {children}
    </Link>
  );
}

/**
 * The way back when going back does something first, as leaving checkout gives up a hold: a
 * form's button that looks the same as `BackLink`.
 */
export function BackButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="submit" {...props} className="text-link text-link--back">
      <Chevron />
      {children}
    </button>
  );
}
