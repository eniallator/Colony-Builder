import { describe, expect, it, vi } from "vitest";

import { defaultWorldConfig } from "./defaults.ts";
import { encWorldConfigUpdate, type WorldConfig } from "./types.ts";
import { applyWorldConfigUpdate, worldConfigUpdateOf } from "./update.ts";

// As it is once it has been carried, with its numbers rounded as they are.
const config = applyWorldConfigUpdate(defaultWorldConfig, defaultWorldConfig);

// A config which differs in both changeable and fixed values.
const changed: WorldConfig = {
  ...config,
  world: {
    ...config.world,
    spawnPos: [3, 4],
    regionSideLength: config.world.regionSideLength + 1,
  },
  player: { startingInventory: { log: 2 } },
  conveyor: {
    ...config.conveyor,
    speed: config.conveyor.speed + 1,
    spacing: config.conveyor.spacing + 1,
  },
  structures: {
    ...config.structures,
    growth: {
      ...config.structures.growth,
      tree: { duration: 1, sproutSize: 2, grownSize: 3 },
    },
  },
  placing: {
    ...config.placing,
    radius: config.placing.radius + 1,
    placeables: {},
  },
  generation: { ...config.generation, seed: "other" },
};

describe("worldConfigUpdateOf", () => {
  it("leaves the fixed values behind", () => {
    const update = worldConfigUpdateOf(changed);

    expect(update.world).toStrictEqual({ spawnPos: [3, 4] });
    expect(update.conveyor).not.toHaveProperty("spacing");
    expect(update).not.toHaveProperty("generation");
  });

  it("throws if the values can't be read back", () => {
    vi.spyOn(encWorldConfigUpdate, "decode").mockReturnValueOnce(undefined);

    expect(() => worldConfigUpdateOf(config)).toThrow("could not be decoded");
  });
});

describe("applyWorldConfigUpdate", () => {
  const applied = applyWorldConfigUpdate(config, changed);

  it("takes up the changeable values", () => {
    expect(applied.world.spawnPos).toStrictEqual([3, 4]);
    expect(applied.conveyor.speed).toBe(changed.conveyor.speed);
    expect(applied.placing.radius).toBe(changed.placing.radius);
    expect(applied.structures.growth.tree.duration).toBe(1);
  });

  it("keeps the fixed values as they were", () => {
    expect(applied.world.regionSideLength).toBe(config.world.regionSideLength);
    expect(applied.conveyor.spacing).toBe(config.conveyor.spacing);
    expect(applied.generation).toStrictEqual(config.generation);
    expect(applied.structures.growth.tree.sproutSize).toBe(
      config.structures.growth.tree.sproutSize
    );
  });

  it("keeps an entry which the update says nothing of", () => {
    expect(applied.placing.placeables).toStrictEqual(config.placing.placeables);
  });

  it("takes the starting inventory whole, so items can be taken out", () => {
    const emptied = applyWorldConfigUpdate(applied, {
      ...changed,
      player: { startingInventory: {} },
    });

    expect(applied.player.startingInventory).toStrictEqual({ log: 2 });
    expect(emptied.player.startingInventory).toStrictEqual({});
  });

  it("adds no entry which the config has none of", () => {
    const applied = applyWorldConfigUpdate(
      { ...config, placing: { ...config.placing, placeables: {} } },
      config
    );

    expect(applied.placing.placeables).toStrictEqual({});
  });
});
