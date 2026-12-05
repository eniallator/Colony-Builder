import { toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { showScreen } from "./screen.ts";

let main: HTMLElement;

beforeEach(() => {
  main = toElement('<main data-screen="loading"></main>');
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
