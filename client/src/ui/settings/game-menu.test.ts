import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupPages } from "../widgets/pages.ts";
import { setupGameMenu } from "./game-menu.ts";
import { standInModal } from "#test/modal";
import { loadPage } from "#test/page";

vi.mock(import("../widgets/pages.ts"), () => ({ setupPages: vi.fn() }));

const onChange = vi.fn();
const showRoot = vi.fn();
const dialog = () => getElement<HTMLDialogElement>("#game-menu");
const idsIn = (selector: string) =>
  [...document.querySelectorAll(`${selector} [id]`)].map(({ id }) => id);

const own = [
  "initial-zoom",
  "min-zoom",
  "max-zoom",
  "controls-heading",
  "controls",
];
const setting = (id: string) =>
  `<div class="config-item"><input id="${id}"></div>`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(setupPages).mockReturnValue(showRoot);
  loadPage();
  // As the settings screen fills it.
  getElement("#settings").append(
    ...["other", ...own].map(id => toElement(setting(id)))
  );
  standInModal(dialog());
  setupGameMenu(onChange);
});

const click = (selector: string) => {
  getElement(selector).click();
};

describe("setupGameMenu", () => {
  it("opens with the player's own settings in it", () => {
    click("#game-menu-btn");

    expect(dialog().open).toBe(true);
    expect(idsIn("#game-settings")).toEqual([
      "initial-zoom",
      "min-zoom",
      "max-zoom",
    ]);
    expect(idsIn("#game-controls")).toEqual(["controls"]);
  });

  it("has pages, and opens on the root one", () => {
    expect(setupPages).toHaveBeenCalledExactlyOnceWith(dialog());

    click("#game-menu-btn");

    expect(showRoot).toHaveBeenCalledOnce();
  });

  it("puts them back where they were once closed", () => {
    const before = idsIn("#settings");
    getElement("#game-menu-btn").click();

    dialog().dispatchEvent(new Event("close"));

    expect(idsIn("#settings")).toEqual(before);
  });

  it("reports a change made in it", () => {
    getElement("#game-menu-btn").click();

    getElement("#min-zoom").dispatchEvent(
      new Event("change", { bubbles: true })
    );

    expect(onChange).toHaveBeenCalledOnce();
  });

  it("fails when a setting is missing", () => {
    getElement("#min-zoom").parentElement?.removeAttribute("class");
    const error = vi.fn((evt: ErrorEvent) => {
      evt.preventDefault();
    });
    window.addEventListener("error", error);

    getElement("#game-menu-btn").click();

    expect(error).toHaveBeenCalledOnce();
    window.removeEventListener("error", error);
  });
});
