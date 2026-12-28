import { toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { showError, showScreen } from "./screen.ts";
import { standInModal } from "#test/modal";

let main: HTMLElement;

beforeEach(() => {
  main = toElement(
    '<main data-screen="loading"><section data-screen="error"><output></output></section></main>'
  );
  document.body.append(main);
});

afterEach(() => {
  main.remove();
});

describe("showScreen", () => {
  it("names the screen on main, for the page's CSS to show it", () => {
    showScreen("game");

    expect(main.dataset["screen"]).toBe("game");
  });
});

describe("showScreen's modals", () => {
  it.each([
    ["game", true],
    ["menu", false],
  ] as const)("on the %s screen, stay open: %s", (screen, stays) => {
    const dialog = standInModal(document.createElement("dialog"));
    main.append(dialog);
    dialog.showModal();

    showScreen(screen);

    expect(dialog.open).toBe(stays);
  });
});

describe("showError", () => {
  it("shows the error screen", () => {
    showError("disconnected");

    expect(main.dataset["screen"]).toBe("error");
  });

  it("says something different for each error", () => {
    showError("disconnected");
    const disconnected = main.textContent;
    showError("alreadyConnected");

    expect(main.textContent).not.toBe(disconnected);
  });
});
