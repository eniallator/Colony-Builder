import { beforeEach, describe, expect, it } from "vitest";

import { defaultClientConfig } from "./defaults.ts";
import { loadClientConfig, saveClientConfig } from "./saved.ts";
import { editableControlNames, type ClientConfig } from "./types.ts";

const [control] = editableControlNames;
const { camera, controls } = defaultClientConfig;
const changed: ClientConfig = {
  ...defaultClientConfig,
  camera: { ...camera, initialZoom: camera.initialZoom + 1 },
  // A binding of another shape from the default.
  controls: { ...controls, [control]: { code: "KeyQ", shift: true } },
};

const stored = () => localStorage.getItem(localStorage.key(0) ?? "") ?? "";
// Puts `text` where the changes are kept.
const store = (text: string) => {
  saveClientConfig(defaultClientConfig);
  localStorage.setItem(localStorage.key(0) ?? "", text);
};

beforeEach(() => {
  localStorage.clear();
});

describe("saveClientConfig", () => {
  it("keeps nothing of a config which is the default", () => {
    saveClientConfig(defaultClientConfig);

    expect(JSON.parse(stored())).toEqual([]);
  });

  it("keeps only what differs", () => {
    saveClientConfig(changed);

    expect(JSON.parse(stored())).toEqual([
      [["camera", "initialZoom"], changed.camera.initialZoom],
      [["controls", control], changed.controls[control]],
    ]);
  });
});

describe("loadClientConfig", () => {
  it("gives the default when nothing is kept", () => {
    expect(loadClientConfig()).toBe(defaultClientConfig);
  });

  it("gives back the config which was saved", () => {
    saveClientConfig(changed);

    expect(loadClientConfig()).toEqual(changed);
  });

  it("takes the default for a bad value, keeping the good ones", () => {
    store(
      JSON.stringify([
        [["camera", "initialZoom"], "far"],
        [["camera", "maxZoom"], camera.maxZoom - 1],
      ])
    );

    expect(loadClientConfig().camera).toEqual({
      ...camera,
      maxZoom: camera.maxZoom - 1,
    });
  });

  it("passes over a change to something there is no longer", () => {
    store(JSON.stringify([[["gone", "value"], 1]]));

    expect(loadClientConfig()).toEqual(defaultClientConfig);
  });

  it.each(["not json", "{}", "[1]", "initial-zoom=3"])(
    "gives the default in place of %j",
    text => {
      store(text);

      expect(loadClientConfig()).toBe(defaultClientConfig);
    }
  );
});
