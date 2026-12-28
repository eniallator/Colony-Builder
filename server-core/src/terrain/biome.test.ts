import {
  biomes,
  defaultWorldConfig,
  setWorldConfig,
  type Biome,
} from "@colony-builder/shared";
import { memoize, typedToEntries } from "niall-utils/data";
import { afterEach, describe, expect, it } from "vitest";

import { biomeTile, createBiomeAt } from "./biome.ts";

const EXTENT = 2000;
const STEP = 64;
// A strip narrower than twice this counts as a sliver.
const SLIVER_HALF_WIDTH = 6;

// Sampled once per seed and shared, since several tests read the same grid.
const sampleGrid = memoize(
  (seed: string) => {
    const biomeAt = createBiomeAt(seed);
    const samples: {
      biome: Biome;
      neighbour: Biome;
      left: Biome;
      right: Biome;
    }[] = [];
    for (let x = -EXTENT; x < EXTENT; x += STEP) {
      for (let y = -EXTENT; y < EXTENT; y += STEP) {
        samples.push({
          biome: biomeAt([x, y]),
          neighbour: biomeAt([x + 1, y]),
          left: biomeAt([x - SLIVER_HALF_WIDTH, y]),
          right: biomeAt([x + SLIVER_HALF_WIDTH, y]),
        });
      }
    }
    return samples;
  },
  seed => seed
);

describe("biomeTile", () => {
  it("is the tile the config gives the biome", () => {
    const { definitions } = defaultWorldConfig.generation.biomes;
    setWorldConfig(defaultWorldConfig);

    for (const [biome, { tile }] of typedToEntries(definitions)) {
      expect(biomeTile(biome)).toBe(tile);
    }
  });
});

describe("createBiomeAt", () => {
  afterEach(() => {
    setWorldConfig(defaultWorldConfig);
  });

  it("throws when the config has no biomes", () => {
    const { generation } = defaultWorldConfig;
    setWorldConfig({
      ...defaultWorldConfig,
      generation: {
        ...generation,
        // as-never-needed: it has to lack the biomes the type requires.
        biomes: { ...generation.biomes, definitions: {} as never },
      },
    });

    expect(() => createBiomeAt("seed")([0, 0])).toThrow("There are no biomes");
  });

  it("is deterministic for the same seed", () => {
    const a = createBiomeAt("seed");
    const b = createBiomeAt("seed");

    for (let i = 0; i < 200; i++) {
      expect(a([i * 37, -i * 53])).toBe(b([i * 37, -i * 53]));
    }
  });

  it("makes the world of only the biomes enabled", () => {
    const { generation } = defaultWorldConfig;
    const [only] = biomes;
    setWorldConfig({
      ...defaultWorldConfig,
      generation: {
        ...generation,
        biomes: { ...generation.biomes, enabled: [only] },
      },
    });
    const biomeAt = createBiomeAt("seed");

    for (let i = 0; i < 200; i++) {
      expect(biomeAt([i * 137, -i * 191])).toBe(only);
    }
  });

  it("differs between seeds", () => {
    const probe = (seed: string) => {
      const biomeAt = createBiomeAt(seed);
      return Array.from({ length: 1000 }, (_, i) =>
        biomeAt([(i * 7919) % 4000, (i * 104729) % 4000])
      );
    };

    expect(probe("seed-a")).not.toEqual(probe("seed-b"));
  });

  it.each(["a", "b", "colony"])(
    "gives every biome a meaningful share of the world (seed %s)",
    seed => {
      const samples = sampleGrid(seed);
      const share = (biome: Biome) =>
        samples.filter(s => s.biome === biome).length / samples.length;

      for (const biome of biomes) {
        expect(share(biome), biome).toBeGreaterThan(0.4 / biomes.length);
      }
    }
  );

  it.each(["a", "b", "colony"])(
    "forms contiguous blobs rather than noise (seed %s)",
    seed => {
      const samples = sampleGrid(seed);
      const same = samples.filter(s => s.biome === s.neighbour).length;

      expect(same / samples.length).toBeGreaterThan(0.99);
    }
  );

  it.each(["a", "b", "colony"])(
    "has no narrow slivers of one biome inside another (seed %s)",
    seed => {
      const samples = sampleGrid(seed);
      const slivers = samples.filter(
        s => s.left === s.right && s.left !== s.biome
      );

      expect(slivers.length / samples.length).toBeLessThan(0.001);
    }
  );
});
