import {
  biomes,
  defaultWorldConfig,
  encCharacter,
  encWorldConfig,
  itemTypes,
} from "@colony-builder/shared";
import { toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";
import { describe, expect, it } from "vitest";

import { defaultClientConfig } from "../../config/index.ts";
import {
  clientConfigFrom,
  createViewParsers,
  worldConfigFrom,
  worldParsers,
} from "./form.ts";

// What the forms hold before anything is changed.
const options = { query: "" };
const view = new SeriForm(
  createViewParsers(),
  toElement("<div></div>"),
  options
).getAllValues();
const untouched = new SeriForm(
  worldParsers,
  toElement("<div></div>"),
  options
).getAllValues();
const [item] = itemTypes;

describe("the parsers", () => {
  it("start from the default configs", () => {
    expect(clientConfigFrom(view)).toEqual(defaultClientConfig);
    expect(worldConfigFrom(untouched, "seed")).toEqual({
      ...defaultWorldConfig,
      generation: { ...defaultWorldConfig.generation, seed: "seed" },
    });
  });
});

describe("clientConfigFrom", () => {
  const zooms = (initial: number, min: number, max: number) =>
    clientConfigFrom({
      ...view,
      "initial-zoom": initial,
      "min-zoom": min,
      "max-zoom": max,
    }).camera;

  it("takes the zooms chosen", () => {
    expect(zooms(3, 2, 4)).toEqual({
      initialZoom: 3,
      minZoom: 2,
      maxZoom: 4,
    });
  });

  it("keeps the starting zoom within limits given either way round", () => {
    expect(zooms(6, 4, 2)).toEqual({
      initialZoom: 4,
      minZoom: 2,
      maxZoom: 4,
    });
  });

  it("keeps a zoom which is out of range within it", () => {
    const { minZoom, maxZoom } = zooms(3, -5, 99);

    expect(minZoom).toBeGreaterThan(0);
    expect(maxZoom).toBeLessThan(99);
  });
});

describe("the character", () => {
  const chosen = (values: Partial<typeof view.character>) =>
    clientConfigFrom({
      ...view,
      character: { ...view.character, ...values },
    }).character;

  it("tidies the spaces of a name", () => {
    expect(chosen({ name: "  Ada   Lovelace " }).name).toBe("Ada Lovelace");
  });

  it.each(["", "<b>"])("takes the default name in place of %j", name => {
    expect(chosen({ name }).name).toBe(defaultClientConfig.character.name);
  });

  it("writes each colour as it is sent", () => {
    const character = chosen({ "hair-colour": "00ff00" });

    expect(character.appearance.colours.hair).toBe("#00ff00");
    expect(encCharacter.guard(character)).toBe(true);
  });
});

describe("worldConfigFrom", () => {
  it("gives a config which can be saved and sent", () => {
    const config = worldConfigFrom(
      {
        ...untouched,
        "player-speed": 999,
        "max-tasks": 1.5,
        "farm-reach": -1,
      },
      "seed"
    );

    expect(encWorldConfig.guard(config)).toBe(true);
    expect(config.entities.speeds.player).toBeLessThan(999);
    expect(config.tasks.maxTasks).toBe(2);
    expect(config.farming.reach).toBeGreaterThan(0);
  });

  it("starts players with only the items counted", () => {
    const starting = untouched.starting.map(held =>
      held.type === item ? { ...held, count: 4 } : held
    );

    const config = worldConfigFrom({ ...untouched, starting }, "seed");

    expect(config.player.startingInventory).toEqual({ [item]: 4 });
  });

  const without = (left: readonly string[]) =>
    worldConfigFrom(
      {
        ...untouched,
        biomes: {
          ...untouched.biomes,
          ...Object.fromEntries(left.map(name => [name, false])),
        },
      },
      "seed"
    ).generation.biomes.enabled;

  it("leaves out the biomes turned off", () => {
    const [first, ...rest] = biomes;

    expect(without([first])).toEqual(rest);
  });

  it("keeps every biome when all are turned off", () => {
    expect(without(biomes)).toEqual(biomes);
  });
});
