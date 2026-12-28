import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupGameMenu } from "./game-menu.ts";
import { standInModal } from "#test/modal";

const onChange = vi.fn();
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
  document.body.replaceChildren(
    toElement(
      `<div id="settings">${["other", ...own].map(setting).join("")}</div>`
    ),
    toElement('<button id="game-menu-btn"></button>'),
    toElement('<dialog id="game-menu"><div id="game-settings"></div></dialog>')
  );
  standInModal(dialog());
  setupGameMenu(onChange);
});

describe("setupGameMenu", () => {
  it("opens with the player's own settings in it", () => {
    getElement("#game-menu-btn").click();

    expect(dialog().open).toBe(true);
    expect(idsIn("#game-settings")).toEqual(own);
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
