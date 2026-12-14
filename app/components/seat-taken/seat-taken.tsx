import { list } from "~/booking/format";
import type { Replacement } from "~/booking/seats";
import { Button } from "~/components/button/button";
import { Notice } from "~/components/notice/notice";

/**
 * Said when a seat the customer chose has gone to someone else: what happened, what they still
 * have, and the nearest way to put it right. The plan rings the same seats it names.
 */
export function SeatTaken({
  yours,
  lost,
  replacement,
  onTake,
  onDismiss,
}: {
  yours: string[];
  lost: string[];
  replacement: Replacement | null;
  onTake: () => void;
  onDismiss: () => void;
}) {
  const one = lost.length === 1;
  const offer = replacement && list(replacement.seats);
  const count = replacement?.seats.length ?? 0;

  return (
    <Notice
      tone="urgent"
      title={one ? `Seat ${lost[0]} was just taken` : `Seats ${list(lost)} were just taken`}
      actions={
        <>
          {replacement && (
            <Button size="small" onClick={onTake}>
              {replacement.replaces === "lost" || count === 1
                ? `Take ${offer} instead`
                : `Move to ${offer}`}
            </Button>
          )}
          <Button look="plain" size="small" onClick={onDismiss}>
            {replacement ? "I'll choose myself" : "Choose another seat"}
          </Button>
        </>
      }
    >
      <p>
        Someone else booked {one ? "it" : "them"} while you were choosing.
        {yours.length > 0 && ` ${list(yours)} ${yours.length === 1 ? "is" : "are"} still yours.`}
        {replacement?.replaces === "lost" &&
          ` ${offer} is free, right beside ${yours.length === 1 ? "it" : "them"}, in the dashed ring on the plan.`}
        {replacement?.replaces === "all" &&
          (count === 1
            ? ` The nearest free seat is ${offer}, in the dashed ring on the plan.`
            : ` The nearest ${count} free seats together are ${offer}, in the dashed ring on the plan.`)}
        {replacement?.replaces === "all" && yours.length > 0 && ` Moving there gives up ${list(yours)}.`}
      </p>
    </Notice>
  );
}
