import { toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ERROR_TEXT, showError, showScreen } from "./screen.ts";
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

describe("showScreen's closed modals", () => {
  it("are left as they are", () => {
    const dialog = standInModal(document.createElement("dialog"));
    const close = vi.spyOn(dialog, "close");
    main.append(dialog);

    showScreen("menu");

    expect(close).not.toHaveBeenCalled();
  });
});

describe("showError", () => {
  it("shows the error screen, with the error's text", () => {
    showError("disconnected");

    expect(main.dataset["screen"]).toBe("error");
    expect(main.textContent).toBe(ERROR_TEXT.disconnected);
  });

  it("says something different for each error", () => {
    showError("disconnected");
    const disconnected = main.textContent;
    showError("alreadyConnected");

    expect(main.textContent).not.toBe(disconnected);
  });
});
