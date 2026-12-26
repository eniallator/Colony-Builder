import {
  biomes,
  defaultWorldConfig,
  setWorldConfig,
  tiles,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLakeTileAt } from "./lake.ts";
import { seededNoise } from "./noise.ts";
import { createShareAt } from "./share.ts";

vi.mock("./noise.ts", () => ({ seededNoise: vi.fn() }));
vi.mock("./share.ts", () => ({ createShareAt: vi.fn() }));

const [biome] = biomes;
const [first, second] = tiles;
const here: Pos = [3, 4];
const noise = () => 0;
const { generation } = defaultWorldConfig;

// Gives the biome `lakeTiles` to make its lakes of.
const withLakes = (lakeTiles: Tile[]) => {
  setWorldConfig({
    ...defaultWorldConfig,
    generation: {
      ...generation,
      biomes: {
        ...generation.biomes,
        definitions: {
          ...generation.biomes.definitions,
          [biome]: { ...generation.biomes.definitions[biome], lakeTiles },
        },
      },
    },
  });
};

beforeEach(() => {
  vi.mocked(seededNoise).mockReset().mockReturnValue(noise);
  vi.mocked(createShareAt)
    .mockReset()
    .mockReturnValue(() => 1);
});

afterEach(() => {
  setWorldConfig(defaultWorldConfig);
});

describe("createLakeTileAt", () => {
  it("makes its own noise from the seed", () => {
    createLakeTileAt("a seed");

    expect(seededNoise).toHaveBeenCalledWith("a seed", "lake-kind");
  });

  it("gives the biome's one lake tile without sharing it out", () => {
    withLakes([first]);

    expect(createLakeTileAt("seed")(here, biome)).toBe(first);
    expect(createShareAt).not.toHaveBeenCalled();
  });

  it("gives the lake tile whose share the position is in", () => {
    withLakes([first, second]);

    expect(createLakeTileAt("seed")(here, biome)).toBe(second);
    const { kind, kindSampleSide, kindSampleStep } = generation.lake;
    expect(createShareAt).toHaveBeenCalledWith(
      noise,
      kind,
      { side: kindSampleSide, step: kindSampleStep },
      2
    );
  });

  it("splits the world just once for each number of shares", () => {
    withLakes([first, second]);
    const lakeTileAt = createLakeTileAt("seed");

    lakeTileAt(here, biome);
    lakeTileAt(here, biome);

    expect(createShareAt).toHaveBeenCalledOnce();
  });

  it("throws for a biome with no lake tiles", () => {
    withLakes([]);

    expect(() => createLakeTileAt("seed")(here, biome)).toThrow(biome);
  });
});
