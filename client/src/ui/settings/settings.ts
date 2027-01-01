import { unsafeLookName, type WorldConfig } from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { debounce } from "niall-utils/timing";
import { addListener, getElement, toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";

import {
  getClientConfig,
  saveClientConfig,
  setClientConfig,
} from "../../config/index.ts";
import { requestAtlas } from "../../render/atlas.ts";
import { showScreen } from "../screen.ts";
import { characterFields, characterFrom } from "./character-form.ts";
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

// Builds the settings screens, showing the active config.
const setupViewSettings = (): void => {
  const element = getElement("#settings");
  element.replaceChildren();
  const settings = new SeriForm(createViewParsers(), element, { query: "" });
  const preview = () => {
    paintPreview(
      getElement<HTMLCanvasElement>("#character-preview"),
      getClientConfig().character.look
    );
  };

  // The character's form is only there once the atlas is.
  let character = () => getClientConfig().character;
  const chosen = () => ({
    ...clientConfigFrom(settings.getAllValues()),
    character: character(),
  });
  const apply = debounce(() => {
    const config = chosen();
    setClientConfig(config);
    saveClientConfig(config);
    preview();
  }, APPLY_DELAY_MS);
  settings.addListener(apply);
  // So that a change made just before leaving is kept.
  window.addEventListener("pagehide", () => {
    saveClientConfig(chosen());
  });

  void requestAtlas().then(atlas => {
    const name = unsafeLookName("player");
    const look = atlas?.composed.looks[name];
    const names = getClientConfig().localisation.looks[name];
    if (look == null || names == null) return;

    const container = getElement("#player-form");
    container.replaceChildren();
    const form = new SeriForm(characterFields(look, names), container, {
      query: "",
    });
    character = () => characterFrom(look, form.getAllValues());
    form.addListener(apply);
  });

  addListener(getElement("#player-btn"), "click", () => {
    showScreen("player");
    preview();
  });
  addListener(getElement("#settings-btn"), "click", () => {
    showScreen("settings");
  });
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

export const setupSettings = (): void => {
  setupViewSettings();
  resetWorldSettings();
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
