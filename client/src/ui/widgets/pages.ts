// A stack of pages, of which only the top one is shown.
import { addListener } from "niall-utils/ui";

/**
 * Has a click on a `data-to` button within `container` open the page it names,
 * and one on a `.back` button leave it. Returns a way back to the root page.
 */
export const setupPages = (container: HTMLElement): (() => void) => {
  // The pages opened from the root, the one shown last.
  let stack: string[] = [];
  const showTop = () => {
    const top = stack.at(-1) ?? "root";
    for (const page of container.querySelectorAll<HTMLElement>("[data-page]")) {
      page.hidden = page.dataset["page"] !== top;
    }
  };
  addListener(container, "click", ({ target }) => {
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLElement>("[data-to], .back");
    if (button == null) return;
    const to = button.dataset["to"];
    if (to != null) stack.push(to);
    else stack.pop();
    showTop();
  });

  return () => {
    stack = [];
    showTop();
  };
};
