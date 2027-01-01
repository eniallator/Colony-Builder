import type { WorldConfig } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { debounce } from "niall-utils/timing";
import { addListener, getElement, toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";

import {
  getClientConfig,
  saveClientConfig,
  setClientConfig,
} from "../../config/index.ts";
import { showMenu } from "../menu/index.ts";
import { showScreen } from "../screen.ts";
import { paintItemIcon } from "../widgets/item.ts";
import {
  clientConfigFrom,
  createViewParsers,
  worldConfigFrom,
  worldParsers,
  type WorldSettings,
} from "./form.ts";
import { paintPreview } from "./preview.ts";

// How long after the last change the player's settings are taken up.
export const APPLY_DELAY_MS = 500;

let worldForm: SeriForm<WorldSettings> | undefined;

const worldSettings = (): SeriForm<WorldSettings> =>
  worldForm ?? raise(new Error("The settings are not set up"));

// Each style's option reads as its name rather than its ID.
const nameOptions = (element: Element): void => {
  const { hairStyles, faceStyles, hatStyles, topStyles, legStyles } =
    getClientConfig().localisation;
  const names = {
    ...hairStyles,
    ...faceStyles,
    ...hatStyles,
    ...topStyles,
    ...legStyles,
  };
  for (const [style, name] of Object.entries(names)) {
    // Several selects may offer the same style.
    for (const option of element.querySelectorAll(`option[value="${style}"]`)) {
      option.textContent = name;
    }
  }
};

// Builds the settings screen, showing the active config.
const setupViewSettings = (): void => {
  const element = getElement("#settings");
  element.replaceChildren();
  const settings = new SeriForm(createViewParsers(), element, { query: "" });

  nameOptions(element);
  // The character has a screen of its own, beside a picture of it.
  getElement("#player-form").replaceChildren(
    getElement(".config-item:has(> #character)", element)
  );
  const preview = () => {
    paintPreview(
      getElement<HTMLCanvasElement>("#character-preview"),
      getClientConfig().character.appearance
    );
  };

  const chosen = () => clientConfigFrom(settings.getAllValues());
  settings.addListener(
    debounce(() => {
      const config = chosen();
      setClientConfig(config);
      saveClientConfig(config);
      preview();
    }, APPLY_DELAY_MS)
  );
  // So that a change made just before leaving is kept.
  window.addEventListener("pagehide", () => {
    saveClientConfig(chosen());
  });

  addListener(getElement("#player-btn"), "click", () => {
    showScreen("player");
    preview();
  });
  addListener(getElement("#settings-btn"), "click", () => {
    showScreen("settings");
  });
  addListener(getElement("#settings-back"), "click", showMenu);
};

const worldPanel = (): HTMLDetailsElement =>
  getElement<HTMLDetailsElement>("#new-world-panel");

// Puts the rules of a new world back to their defaults, out of sight.
const resetWorldSettings = (): void => {
  const container = toElement("<div></div>");
  getElement("#new-world-settings").replaceChildren(container);
  worldForm = new SeriForm(worldParsers, container, { query: "" });
  worldPanel().open = false;
};

const setupWorldSettings = (): void => {
  resetWorldSettings();
  addListener(worldPanel(), "toggle", () => {
    if (!worldPanel().open) return;
    // Painted as they are shown, by when the atlas has loaded.
    const element = getElement("#new-world-settings");
    for (const { type } of worldSettings().getValue("starting")) {
      paintItemIcon(getElement(`[data-item="${type}"]`, element), type);
    }
  });
};

export const setupSettings = (): void => {
  setupViewSettings();
  setupWorldSettings();
};

// The seed typed for a new world, if any.
export const newWorldSeed = (): string =>
  worldSettings().getValue("new-seed").trim();

/**
 * The config a new world with `seed` starts on, as its settings have it, which
 * then go back to their defaults.
 */
export const newWorldConfig = (seed: string): WorldConfig => {
  const config = worldConfigFrom(worldSettings().getAllValues(), seed);
  resetWorldSettings();
  return config;
};
