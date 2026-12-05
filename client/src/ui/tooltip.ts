import { clamp } from "niall-utils/math";
import { addListener, toElement } from "niall-utils/ui";

/** Used when the page has not set `--art-px`. */
const DEFAULT_ART_PX = 2;
/** How far the caret reaches past the tooltip's box, and the space after it. */
const CARET_ART_PX = 4;
const GAP_ART_PX = 1;
/** Half the width of the caret's outline. */
const CARET_HALF_ART_PX = 5;
/** The least space kept between a tooltip and the edge of the window. */
const EDGE_ART_PX = 4;

const artPxOf = (): number => {
  const size = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--art-px")
  );
  return Number.isNaN(size) ? DEFAULT_ART_PX : size;
};

/**
 * Has the text of an element's `data-tip` shown in a tooltip while the pointer
 * is over it: above the element, or below it with no room above, and with a
 * caret pointing at its middle. It is in the top layer, so no list clips it.
 */
export const setupTooltip = (): void => {
  const tooltip = toElement(
    '<div class="tooltip" role="tooltip" popover="manual"></div>'
  );
  document.body.append(tooltip);

  const hide = (): void => {
    tooltip.hidePopover();
  };

  const show = (holder: HTMLElement, text: string): void => {
    tooltip.textContent = text;
    tooltip.showPopover();

    const unit = artPxOf();
    const clearance = (CARET_ART_PX + GAP_ART_PX) * unit;
    const margin = EDGE_ART_PX * unit;
    const anchor = holder.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tooltip;

    const middle = anchor.left + anchor.width / 2;
    const left = clamp(
      middle - width / 2,
      margin,
      Math.max(margin, window.innerWidth - width - margin)
    );
    const isAbove = anchor.top - clearance - height >= 0;
    const top = isAbove
      ? anchor.top - clearance - height
      : anchor.bottom + clearance;

    tooltip.dataset["side"] = isAbove ? "above" : "below";
    // Kept on the box, where a window's edge has pushed it off the element.
    const caret = clamp(
      middle - left,
      CARET_HALF_ART_PX * unit,
      Math.max(CARET_HALF_ART_PX * unit, width - CARET_HALF_ART_PX * unit)
    );
    tooltip.style.setProperty("--caret-x", `${Math.round(caret)}px`);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  };

  const root = document.documentElement;
  addListener(root, "pointerover", ({ target }) => {
    const holder =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-tip]")
        : null;
    const text = holder?.dataset["tip"];
    if (holder == null || text == null) hide();
    else show(holder, text);
  });
  addListener(root, "pointerleave", hide);
  addListener(root, "pointerdown", hide);
};
