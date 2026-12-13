import type { KeyboardEvent } from "react";

/** Submits an active dialog form when Enter is pressed in a single-line input. */
export const submitOnEnter = (
  event: KeyboardEvent<HTMLElement>,
  submit: () => void,
) => {
  if (
    event.key !== "Enter" ||
    event.nativeEvent.isComposing ||
    event.shiftKey ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey
  ) return;

  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (["button", "checkbox", "radio", "submit", "file"].includes(target.type)) return;
  if (target.closest("[role='combobox'], [role='listbox'], [role='button']")) return;

  event.preventDefault();
  event.stopPropagation();
  submit();
};
