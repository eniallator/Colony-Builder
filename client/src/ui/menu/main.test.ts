import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupJoin } from "./join.ts";
import { setupMenu, showMenu } from "./main.ts";
import { setupWorlds } from "./worlds.ts";
import { loadPage } from "#test/page";

vi.mock("./join.ts", () => ({ setupJoin: vi.fn() }));
vi.mock("./worlds.ts", () => ({ setupWorlds: vi.fn() }));

const play = vi.fn();
const newSeed = vi.fn();
const screen = () => getElement("main").dataset["screen"];

beforeEach(() => {
  vi.clearAllMocks();
  loadPage();
  setupMenu(play, newSeed);
});

describe("the main menu", () => {
  it("is shown by showMenu", () => {
    showMenu();

    expect(screen()).toBe("menu");
  });

  it("is returned to by a back button", () => {
    getElement('section[data-screen="worlds"] .back').click();

    expect(screen()).toBe("menu");
  });

  it("leaves the back buttons within a screen alone", () => {
    getElement("#game-menu .back").click();

    expect(screen()).toBe("loading");
  });

  it("sets up the screens which choose a game", () => {
    expect(setupWorlds).toHaveBeenCalledExactlyOnceWith(play, newSeed);
    expect(setupJoin).toHaveBeenCalledExactlyOnceWith(play);
  });
});
