import { useId } from "react";

import "./field.css";

/**
 * One thing to type, with its label always showing, an optional hint under the label, and
 * the error under the box when there is one. Every other prop goes to the input.
 */
export function Field({
  label,
  hint,
  error,
  width = "full",
  ...input
}: {
  label: string;
  /** How to fill it in, or why it is asked for. */
  hint?: string;
  /** What is wrong and how to put it right. Its presence marks the field invalid. */
  error?: string;
  /** "short" for a few characters: an expiry date, a security code. */
  width?: "full" | "short";
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "className" | "width">) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="field" data-width={width} data-invalid={error ? true : undefined}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {hint && (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <input
        {...input}
        className="field__input"
        id={id}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <p className="field__error" id={`${id}-error`}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M8 1.5 15 14H1Z" />
            <path d="M8 6.2v3.6M8 11.9v.1" />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Fields that belong on one line, a card's number, expiry date and security code: each box as
 * wide as what it holds (`columns`, one track each), and what is wrong with any of them said under
 * the row at its full width, in the fields' order, so a sentence never wraps inside a short box.
 */
export function FieldRow({ columns, children }: { columns: string; children: React.ReactNode }) {
  return (
    <div className="field-row" style={{ "--field-row-columns": columns } as React.CSSProperties}>
      {children}
    </div>
  );
}
