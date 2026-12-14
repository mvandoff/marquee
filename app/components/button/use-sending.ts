import { useEffect, useRef } from "react";
import { useNavigation } from "react-router";

/**
 * For the forms that post to `action`: what is on its way, and a way to send it only once.
 *
 * `sending` is the form's fields from the press until the page it leads to has opened, the
 * redirect's load included, so its button can say it is working; null when nothing is on its way.
 * `once` is the forms' `onSubmit`: a second press before the first has been answered sends nothing.
 */
export function useSending(action: string): { sending: FormData | null; once: (event: React.FormEvent) => void } {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle" && navigation.formMethod === "POST" && navigation.formAction === action;

  // Kept in a ref, which a second click reads at once: the page's own state lags a render behind.
  const sent = useRef(false);
  useEffect(() => {
    if (navigation.state === "idle") sent.current = false;
  }, [navigation.state]);

  return {
    sending: busy ? (navigation.formData ?? new FormData()) : null,
    once: (event) => {
      if (sent.current) event.preventDefault();
      else sent.current = true;
    },
  };
}
