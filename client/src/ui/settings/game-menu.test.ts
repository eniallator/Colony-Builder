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
    toElement(`
      <dialog id="game-menu">
        <section data-page="root">
          <button data-to="settings"></button>
          <button data-to="controls"><span></span></button>
          <p></p>
        </section>
        <section data-page="settings">
          <button class="back"></button>
          <div id="game-settings"></div>
        </section>
        <section data-page="controls">
          <button class="back"></button>
          <div id="game-controls"></div>
        </section>
      </dialog>`)
  );
  standInModal(dialog());
  setupGameMenu(onChange);
});

const shownPages = () =>
  [...document.querySelectorAll<HTMLElement>("[data-page]")]
    .filter(({ hidden }) => !hidden)
    .map(({ dataset }) => dataset["page"]);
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

  it.each(["settings", "controls"])("goes to %s and back", page => {
    click("#game-menu-btn");
    expect(shownPages()).toEqual(["root"]);

    click(`[data-to="${page}"]`);
    expect(shownPages()).toEqual([page]);

    click(`[data-page="${page}"] .back`);
    expect(shownPages()).toEqual(["root"]);
  });

  it("goes by a click on what is inside a button", () => {
    click("#game-menu-btn");

    click('[data-to="controls"] span');

    expect(shownPages()).toEqual(["controls"]);
  });

  it("stays put on a click elsewhere", () => {
    click("#game-menu-btn");
    click('[data-to="settings"]');

    click("p");
    dialog().firstChild?.dispatchEvent(new Event("click", { bubbles: true }));

    expect(shownPages()).toEqual(["settings"]);
  });

  it("opens on the root again", () => {
    click("#game-menu-btn");
    click('[data-to="settings"]');
    dialog().close();

    click("#game-menu-btn");

    expect(shownPages()).toEqual(["root"]);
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
