import { hairStyles } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  defaultClientConfig,
  getClientConfig,
  loadClientConfig,
  setClientConfig,
} from "../../config/index.ts";
import { showMenu } from "../menu/index.ts";
import { showScreen } from "../screen.ts";
import { paintItemIcon } from "../widgets/item.ts";
import { paintPreview } from "./preview.ts";
import {
  APPLY_DELAY_MS,
  newWorldConfig,
  newWorldSeed,
  setupSettings,
} from "./settings.ts";

vi.mock("../menu/index.ts", () => ({ showMenu: vi.fn() }));
vi.mock("../screen.ts", () => ({ showScreen: vi.fn() }));
vi.mock("../widgets/item.ts", () => ({ paintItemIcon: vi.fn() }));
vi.mock("./preview.ts", () => ({ paintPreview: vi.fn() }));

const input = (id: string) => getElement<HTMLInputElement>(`#${id}`);
const change = (id: string, value: string) => {
  input(id).value = value;
  input(id).dispatchEvent(new Event("change"));
};
const panel = () => getElement<HTMLDetailsElement>("#new-world-panel");
const toggle = () => getElement("#new-world-panel summary");

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setClientConfig(defaultClientConfig);
  document.body.replaceChildren(
    toElement('<button id="settings-btn"></button>'),
    toElement('<div id="settings"></div>'),
    toElement('<button id="settings-back"></button>'),
    toElement('<button id="player-btn"></button>'),
    toElement('<div id="player-form"></div>'),
    toElement('<canvas id="character-preview"></canvas>'),
    toElement(`<details id="new-world-panel">
      <summary></summary>
      <div id="new-world-settings"></div>
    </details>`)
  );
});

describe("setupSettings", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies and keeps a change once the changes stop", () => {
    setupSettings();
    const before = getClientConfig().camera.initialZoom;

    change("initial-zoom", "3");
    vi.advanceTimersByTime(APPLY_DELAY_MS - 1);

    expect(getClientConfig().camera.initialZoom).toBe(before);
    expect(loadClientConfig().camera.initialZoom).toBe(before);
    vi.advanceTimersByTime(1);
    expect(getClientConfig().camera.initialZoom).toBe(3);
    expect(loadClientConfig().camera.initialZoom).toBe(3);
  });

  it("keeps a change made just before the page is left", () => {
    setupSettings();
    change("initial-zoom", "3");

    window.dispatchEvent(new Event("pagehide"));

    expect(loadClientConfig().camera.initialZoom).toBe(3);
  });

  it("shows the active config", () => {
    setClientConfig({
      ...defaultClientConfig,
      character: { ...defaultClientConfig.character, name: "Ada" },
    });

    setupSettings();

    expect(input("character-name").value).toBe("Ada");
  });

  it("moves the character to its own screen", () => {
    setupSettings();

    expect(input("character-name").closest("#player-form")).not.toBeNull();
    expect(input("initial-zoom").closest("#settings")).not.toBeNull();
  });

  it("opens the character screen with its picture painted", () => {
    setupSettings();

    getElement("#player-btn").click();

    expect(showScreen).toHaveBeenCalledExactlyOnceWith("player");
    expect(paintPreview).toHaveBeenCalledExactlyOnceWith(
      getElement("#character-preview"),
      getClientConfig().character.appearance
    );
  });

  it("repaints the picture as the character changes", () => {
    setupSettings();

    // A colour reports as it is picked.
    input("character-hair-colour").value = "#00ff00";
    input("character-hair-colour").dispatchEvent(new Event("input"));
    expect(paintPreview).not.toHaveBeenCalled();
    vi.advanceTimersByTime(APPLY_DELAY_MS);

    expect(paintPreview).toHaveBeenCalledExactlyOnceWith(
      getElement("#character-preview"),
      getClientConfig().character.appearance
    );
    expect(getClientConfig().character.appearance.colours.hair).toBe("#00ff00");
  });

  it("names each style in its list", () => {
    setupSettings();

    const [style] = hairStyles;
    expect(getElement(`option[value="${style}"]`).textContent).toBe(
      getClientConfig().localisation.hairStyles[style]
    );
  });

  it("opens the settings, and returns to the menu from them", () => {
    setupSettings();

    getElement("#settings-btn").click();
    expect(showScreen).toHaveBeenCalledExactlyOnceWith("settings");

    getElement("#settings-back").click();
    expect(showMenu).toHaveBeenCalledOnce();
  });
});

describe("the new world settings", () => {
  it("have the icon of every listed item painted once shown", async () => {
    setupSettings();

    toggle().click();

    const rows = [...panel().querySelectorAll("[data-item]")];
    expect(rows.length).toBeGreaterThan(0);
    await vi.waitFor(() => {
      expect(vi.mocked(paintItemIcon).mock.calls.map(([row]) => row)).toEqual(
        rows
      );
    });
  });

  it("have nothing painted as they close", async () => {
    setupSettings();
    const toggled = vi.fn();
    panel().addEventListener("toggle", toggled);

    panel().dispatchEvent(new Event("toggle"));

    await vi.waitFor(() => {
      expect(toggled).toHaveBeenCalled();
    });
    expect(paintItemIcon).not.toHaveBeenCalled();
  });

  it("are not kept", () => {
    setupSettings();
    const before = input("player-speed").value;
    change("player-speed", "12");

    setupSettings();

    expect(input("player-speed").value).toBe(before);
  });
});

describe("newWorldSeed", () => {
  it("is what is typed, without the space around it", () => {
    setupSettings();
    expect(newWorldSeed()).toBe("");

    change("new-seed", " a seed ");

    expect(newWorldSeed()).toBe("a seed");
  });

  it("is sent with the form which names the world", () => {
    setupSettings();

    expect(input("new-seed").getAttribute("form")).toBe("create-world");
  });
});

describe("newWorldConfig", () => {
  it("is as the settings have it, with the seed given", () => {
    setupSettings();
    change("player-speed", "12");

    const config = newWorldConfig("a seed");

    expect(config.player.speed).toBe(12);
    expect(config.generation.seed).toBe("a seed");
  });

  it("puts the settings back to their defaults, closed", () => {
    setupSettings();
    const before = input("player-speed").value;
    toggle().click();
    change("player-speed", "12");

    newWorldConfig("a seed");

    expect(input("player-speed").value).toBe(before);
    expect(panel().open).toBe(false);
  });

  it("fails before the settings are set up", async () => {
    vi.resetModules();
    const fresh = await import("./settings.ts");

    expect(() => fresh.newWorldConfig("seed")).toThrow("not set up");
  });
});
