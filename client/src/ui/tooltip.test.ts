import { getElement, toElement } from "niall-utils/ui";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { setupTooltip } from "./tooltip.ts";

/** One art pixel, in CSS pixels. */
const UNIT = 2;
/** What the tooltip measures, as jsdom does no layout. */
const SIZE = { width: 40, height: 20 };

const showPopover = vi.fn();
const hidePopover = vi.fn();

const tooltip = () => getElement(".tooltip");

/** An element with a tip, where jsdom has been told it is. */
const holderAt = (
  rect: { left: number; top: number; width: number; height: number },
  tip = "Tip text"
) => {
  const holder = toElement(`<button data-tip="${tip}"><span></span></button>`);
  document.body.append(holder);
  vi.spyOn(holder, "getBoundingClientRect").mockReturnValue({
    ...rect,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    x: rect.left,
    y: rect.top,
    toJSON: () => ({}),
  });
  return holder;
};

const hover = (target: EventTarget) => {
  target.dispatchEvent(new Event("pointerover", { bubbles: true }));
};

beforeAll(() => {
  // jsdom has no Popover API.
  Object.defineProperty(HTMLElement.prototype, "showPopover", {
    value: showPopover,
    configurable: true,
  });
  Object.defineProperty(HTMLElement.prototype, "hidePopover", {
    value: hidePopover,
    configurable: true,
  });
  setupTooltip();
});

beforeEach(() => {
  showPopover.mockReset();
  hidePopover.mockReset();
  document.documentElement.style.setProperty("--art-px", `${UNIT}px`);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(
    SIZE.width
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(
    SIZE.height
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const holder of document.querySelectorAll("[data-tip]")) {
    holder.remove();
  }
});

describe("setupTooltip", () => {
  it("adds a tooltip in the top layer, which is not shown yet", () => {
    expect(tooltip().getAttribute("popover")).toBe("manual");
    expect(tooltip().getAttribute("role")).toBe("tooltip");
    expect(showPopover).not.toHaveBeenCalled();
  });

  it("shows the text of the tip over the element it is for", () => {
    hover(holderAt({ left: 100, top: 100, width: 30, height: 10 }, "Say this"));

    expect(showPopover).toHaveBeenCalledOnce();
    expect(tooltip().textContent).toBe("Say this");
  });

  it("is centred above the element, its caret at the element's middle", () => {
    hover(holderAt({ left: 100, top: 100, width: 30, height: 10 }));

    const { style, dataset } = tooltip();
    // Its middle (115) less half its width, and clear of the caret above.
    expect(style.left).toBe("95px");
    expect(style.top).toBe(`${100 - 5 * UNIT - SIZE.height}px`);
    expect(style.getPropertyValue("--caret-x")).toBe("20px");
    expect(dataset["side"]).toBe("above");
  });

  it("is shown for something inside the element too", () => {
    const holder = holderAt({ left: 100, top: 100, width: 30, height: 10 });

    hover(holder.querySelector("span") ?? holder);

    expect(showPopover).toHaveBeenCalledOnce();
  });

  it("goes below the element where there is no room above", () => {
    hover(holderAt({ left: 100, top: 5, width: 30, height: 10 }));

    const { style, dataset } = tooltip();
    expect(style.top).toBe(`${15 + 5 * UNIT}px`);
    expect(dataset["side"]).toBe("below");
  });

  it("keeps clear of the window's edge, its caret still on the box", () => {
    hover(holderAt({ left: 0, top: 100, width: 10, height: 10 }));

    expect(tooltip().style.left).toBe(`${4 * UNIT}px`);
    expect(tooltip().style.getPropertyValue("--caret-x")).toBe(`${5 * UNIT}px`);
  });

  it("keeps clear of the window's far edge", () => {
    const edge = window.innerWidth;
    hover(holderAt({ left: edge - 10, top: 100, width: 10, height: 10 }));

    expect(tooltip().style.left).toBe(`${edge - SIZE.width - 4 * UNIT}px`);
    expect(tooltip().style.getPropertyValue("--caret-x")).toBe(
      `${SIZE.width - 5 * UNIT}px`
    );
  });

  it("falls back to a pixel of two when the page has no size for one", () => {
    document.documentElement.style.removeProperty("--art-px");

    hover(holderAt({ left: 100, top: 100, width: 30, height: 10 }));

    expect(tooltip().style.top).toBe(`${100 - 5 * 2 - SIZE.height}px`);
  });

  it("hides when the pointer moves onto something with no tip", () => {
    hover(document.body);

    expect(hidePopover).toHaveBeenCalledOnce();
    expect(showPopover).not.toHaveBeenCalled();
  });

  it("hides when the pointer moves onto something which is not an element", () => {
    const text = document.createTextNode("");
    document.body.append(text);

    hover(text);
    text.remove();

    expect(hidePopover).toHaveBeenCalledOnce();
  });

  it("hides when the pointer leaves the window, or is pressed", () => {
    document.documentElement.dispatchEvent(new Event("pointerleave"));
    document.documentElement.dispatchEvent(
      new Event("pointerdown", { bubbles: true })
    );

    expect(hidePopover).toHaveBeenCalledTimes(2);
  });
});
