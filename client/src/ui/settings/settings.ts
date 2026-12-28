import type { WorldConfig } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";

import { defaultClientConfig, setClientConfig } from "../../config/index.ts";
import { showMenu } from "../menu.ts";
import { showScreen } from "../screen.ts";
import { paintItemIcon } from "../widgets/item.ts";
import {
  clientConfigFrom,
  createViewParsers,
  worldConfigFrom,
  worldParsers,
  type WorldSettings,
} from "./form.ts";

// Where the browser keeps what its player has changed.
const SETTINGS_KEY = "settings";

let worldForm: SeriForm<WorldSettings> | undefined;

const worldSettings = (): SeriForm<WorldSettings> =>
  worldForm ?? raise(new Error("The settings are not set up"));

// Builds the settings screen, and puts the player's own settings in force.
const setupViewSettings = (): void => {
  const element = getElement("#settings");
  element.replaceChildren();
  // The forms are named from the active config, so there must be one first.
  setClientConfig(defaultClientConfig);
  const settings = new SeriForm(createViewParsers(), element, {
    query: localStorage.getItem(SETTINGS_KEY) ?? "",
  });

  const apply = () => {
    setClientConfig(clientConfigFrom(settings.getAllValues()));
  };
  apply();
  settings.addListener(() => {
    localStorage.setItem(SETTINGS_KEY, settings.serialiseToUrlParams());
    apply();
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

/**
 * The config a new world with `seed` starts on, as its settings have it, which
 * then go back to their defaults.
 */
export const newWorldConfig = (seed: string): WorldConfig => {
  const config = worldConfigFrom(worldSettings().getAllValues(), seed);
  resetWorldSettings();
  return config;
};
