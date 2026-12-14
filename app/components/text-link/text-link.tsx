import { Link, type LinkProps } from "react-router";

import "./text-link.css";

/** A link in or under a line of words. */
export function TextLink({ className, ...props }: LinkProps) {
  return <Link {...props} className={className ? `text-link ${className}` : "text-link"} />;
}

/** The way back to the page this one came from, at the top of a page. */
export function BackLink({ children, ...props }: LinkProps) {
  return (
    <Link {...props} className="text-link text-link--back">
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d="M7.5 2.5 4 6l3.5 3.5" />
      </svg>
      {children}
    </Link>
  );
}
