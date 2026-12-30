import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupJoin } from "./join.ts";
import { setupMenu, showMenu } from "./main.ts";
import { setupWorlds } from "./worlds.ts";

vi.mock("./join.ts", () => ({ setupJoin: vi.fn() }));
vi.mock("./worlds.ts", () => ({ setupWorlds: vi.fn() }));

const play = vi.fn();
const newSeed = vi.fn();
const screen = () => getElement("main").dataset["screen"];

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = `
    <main data-screen="loading">
      <div class="menu"><header><button class="back"></button></header></div>
      <header><button id="other" class="back"></button></header>
    </main>`;
  setupMenu(play, newSeed);
});

describe("the main menu", () => {
  it("is shown by showMenu", () => {
    showMenu();

    expect(screen()).toBe("menu");
  });

  it("is returned to by a back button", () => {
    getElement(".back").click();

    expect(screen()).toBe("menu");
  });

  it("leaves the back buttons within a screen alone", () => {
    getElement("#other").click();

    expect(screen()).toBe("loading");
  });

  it("sets up the screens which choose a game", () => {
    expect(setupWorlds).toHaveBeenCalledExactlyOnceWith(play, newSeed);
    expect(setupJoin).toHaveBeenCalledExactlyOnceWith(play);
  });
});
