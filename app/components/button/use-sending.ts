import { useRef } from "react";
import { useNavigation, useSubmit, type SubmitOptions } from "react-router";

type SendOptions = Pick<SubmitOptions, "replace" | "preventScrollReset">;

/**
 * For the forms that post to `action`: what is on its way, and a way to send it only once.
 *
 * `sending` is the form's fields from the press until the page it leads to has opened, the
 * redirect's load included, so its button can say it is working; null when nothing is on its way.
 * `send(options)` is a form's `onSubmit`: it sends the form, with `replace` and
 * `preventScrollReset` as `<Form>` takes them, and a second press before the first has been
 * answered sends nothing. `onItsWay` says whether one of them is still on its way.
 */
export function useSending(action: string): {
  sending: FormData | null;
  send: (options?: SendOptions) => (event: React.FormEvent<HTMLFormElement>) => void;
  onItsWay: () => boolean;
} {
  const navigation = useNavigation();
  const submit = useSubmit();
  const busy = navigation.state !== "idle" && navigation.formMethod === "POST" && navigation.formAction === action;

  // Set at the press and cleared when that submission has finished: answered, and the page it
  // leads to loaded, or overtaken by another navigation. A ref, which a second press reads at
  // once, where the page's own state lags a render behind.
  const onItsWay = useRef(false);

  return {
    sending: busy ? (navigation.formData ?? new FormData()) : null,
    send: (options) => (event) => {
      // Sent here rather than by <Form>, for the promise that says when it has finished.
      event.preventDefault();
      if (onItsWay.current) return;
      onItsWay.current = true;
      const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      submit(submitter ?? event.currentTarget, { method: "post", action, ...options }).finally(() => {
        onItsWay.current = false;
      });
    },
    onItsWay: () => onItsWay.current,
  };
}
