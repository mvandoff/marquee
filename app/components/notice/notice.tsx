import "./notice.css";

/**
 * A sign on the wall. "urgent" is the exit sign: something happened that the customer has to
 * act on now, and there is at most one on a page. "plain" is a plate: worth knowing, no hurry.
 * In a wide space the actions stand beside the words; in a narrow one, under them.
 */
export function Notice({
  tone = "plain",
  title,
  children,
  actions,
}: {
  tone?: "urgent" | "plain";
  title: string;
  /** What happened and what the customer still has, in sentences. */
  children?: React.ReactNode;
  /** Buttons: the way to put it right first. */
  actions?: React.ReactNode;
}) {
  return (
    <div className="notice" data-tone={tone} role={tone === "urgent" ? "alert" : "status"}>
      <div className="notice__sign">
        <div className="notice__words">
          <h2 className="notice__title">{title}</h2>
          {children}
        </div>
        {actions && <div className="notice__actions">{actions}</div>}
      </div>
    </div>
  );
}
