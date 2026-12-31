// A panel whose text can be copied.
import { addListener, getElement, toElement } from "niall-utils/ui";

/** Floats a button in a panel's corner, which copies what its output says. */
export const setupCopyPanel = (panel: HTMLElement, label: string): void => {
  const button = toElement(
    `<button type="button" class="copy ghost" data-tip="${label}" aria-label="${label}">
      <span class="px-icon"></span>
    </button>`
  );
  addListener(button, "click", () => {
    // Where there is no secure context there is no clipboard.
    if (!("clipboard" in navigator)) return;
    void navigator.clipboard.writeText(getElement("output", panel).textContent);
  });
  panel.append(button);
};
