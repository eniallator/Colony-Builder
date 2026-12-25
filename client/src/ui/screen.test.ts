import { toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { showError, showScreen } from "./screen.ts";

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
