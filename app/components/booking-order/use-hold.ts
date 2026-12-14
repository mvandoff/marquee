import { useEffect, useState } from "react";

/**
 * The seconds left on a hold, counting down from `secondsLeft` against the clock rather than the
 * ticks, so a page left in the background is still right when it comes back. A new `start` (the
 * loader's answer for a hold just taken again) starts it afresh. 0 once it has run out.
 */
export function useHold(secondsLeft: number, start: unknown): number {
  const [left, setLeft] = useState(secondsLeft);
  // A new hold shows its full time from its first render, not one frame of the old one's end.
  const [held, setHeld] = useState(start);
  if (held !== start) {
    setHeld(start);
    setLeft(secondsLeft);
  }

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const deadline = Date.now() + secondsLeft * 1000;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const rest = deadline - Date.now();
      const now = Math.max(0, Math.ceil(rest / 1000));
      setLeft(now);
      // Wake just after the next whole second.
      if (now > 0) timer = setTimeout(tick, (rest % 1000) + 20);
    };
    timer = setTimeout(tick, 1000);
    return () => clearTimeout(timer);
    // Only a new hold restarts the count.
  }, [start]);

  return left;
}
