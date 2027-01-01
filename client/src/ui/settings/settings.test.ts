import { unsafeLookName } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";
import { textParser } from "seriform";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  defaultClientConfig,
  getClientConfig,
  loadClientConfig,
  setClientConfig,
} from "../../config/index.ts";
import { requestAtlas } from "../../render/atlas.ts";
import { showScreen } from "../screen.ts";
import { characterFields, characterFrom } from "./character-form.ts";
import { paintPreview } from "./preview.ts";
import {
  APPLY_DELAY_MS,
  newWorldConfig,
  newWorldSeed,
  setupSettings,
} from "./settings.ts";
import { loadPage } from "#test/page";
import { atlasOf } from "#test/render";

vi.mock("../screen.ts", () => ({ showScreen: vi.fn() }));
vi.mock("../../render/atlas.ts", () => ({ requestAtlas: vi.fn() }));
vi.mock("./character-form.ts", () => ({
  characterFields: vi.fn(),
  characterFrom: vi.fn(),
}));

const PLAYER = unsafeLookName("player");
const look = { slots: [] };
const built = { name: "Built", look: { parts: {}, colours: {} } };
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
  loadPage();
  vi.mocked(requestAtlas).mockResolvedValue({
    ...atlasOf({}),
    composed: { looks: { [PLAYER]: look }, sprites: {} },
  });
  vi.mocked(characterFields).mockReturnValue({
    nickname: textParser({ label: "Nickname" }),
  });
  vi.mocked(characterFrom).mockReturnValue(built);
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

  // The character's form is built once the atlas has answered.
  const ready = async () => {
    setupSettings();
    await vi.advanceTimersByTimeAsync(0);
  };

  it("builds the character's form on its own screen", async () => {
    await ready();

    expect(characterFields).toHaveBeenCalledExactlyOnceWith(
      look,
      getClientConfig().localisation.looks[PLAYER]
    );
    expect(input("nickname").closest("#player-form")).not.toBeNull();
  });

  it.each([
    ["no atlas", undefined],
    ["no look for a player", atlasOf({})],
  ])("has no character form with %s", async (_, atlas) => {
    vi.mocked(requestAtlas).mockResolvedValue(atlas);

    await ready();

    expect(characterFields).not.toHaveBeenCalled();
    change("initial-zoom", "3");
    vi.advanceTimersByTime(APPLY_DELAY_MS);
    expect(getClientConfig().character).toEqual(defaultClientConfig.character);
  });

  it("opens the character screen with its picture painted", () => {
    setupSettings();

    getElement("#player-btn").click();

    expect(showScreen).toHaveBeenCalledExactlyOnceWith("player");
    expect(paintPreview).toHaveBeenCalledExactlyOnceWith(
      getElement("#character-preview"),
      getClientConfig().character.look
    );
  });

  it("applies and repaints as the character changes", async () => {
    await ready();

    change("nickname", "Ada");
    expect(paintPreview).not.toHaveBeenCalled();
    vi.advanceTimersByTime(APPLY_DELAY_MS);

    expect(characterFrom).toHaveBeenLastCalledWith(look, { nickname: "Ada" });
    expect(getClientConfig().character).toBe(built);
    expect(paintPreview).toHaveBeenCalledExactlyOnceWith(
      getElement("#character-preview"),
      built.look
    );
  });

  it("opens the settings", () => {
    setupSettings();

    getElement("#settings-btn").click();

    expect(showScreen).toHaveBeenCalledExactlyOnceWith("settings");
  });
});

describe("the new world settings", () => {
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

    expect(config.entities.speeds.player).toBe(12);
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
