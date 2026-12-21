import {
  defaultDataConfig,
  getDataConfig,
  idxToPos,
  plantTypes,
  regionPosToId,
  setDataConfig,
  tiles,
  tileToId,
  unsafeRegionPos,
  type Tile,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { biomeTile, createBiomeAt } from "./biome.ts";
import { fbm, seededNoise } from "./noise.ts";
import { createStoneAt } from "./stone.ts";
import { createWorldGenerator } from "./worldGenerator.ts";

// What each pass makes is not under test here, only how they are put together.
vi.mock("./biome.ts", () => ({ biomeTile: vi.fn(), createBiomeAt: vi.fn() }));
vi.mock("./noise.ts", () => ({ fbm: vi.fn(), seededNoise: vi.fn() }));
vi.mock("./stone.ts", () => ({ createStoneAt: vi.fn() }));

const { generation, world } = defaultDataConfig;
const { regionSideLength } = world;
const { level: lakeLevel } = generation.lake;
const [growBiome, growths] =
  typedToEntries(
    generation.biomes.structures as Required<
      typeof generation.biomes.structures
    >
  )[0] ?? raise(new Error("Nothing grows anywhere"));
const [growth = raise(new Error("Nothing grows in the biome"))] = growths;
const [growTile = raise(new Error("Nothing grows on anything"))] =
  defaultDataConfig.structures.placeableOn[growth.structure.type] ?? [];
const { lakeTile } = generation.biomes.definitions[growBiome];
const landTile =
  tiles.find(tile => tile !== lakeTile) ?? raise(new Error("Only lakes"));

const region = regionPosToId(unsafeRegionPos([3, -2]));

beforeEach(() => {
  vi.mocked(createBiomeAt)
    .mockReset()
    .mockReturnValue(() => growBiome);
  vi.mocked(biomeTile).mockReset().mockReturnValue(landTile);
  vi.mocked(createStoneAt)
    .mockReset()
    .mockReturnValue(() => undefined);
  vi.mocked(seededNoise)
    .mockReset()
    .mockReturnValue(() => 0);
  vi.mocked(fbm).mockReset().mockReturnValue(lakeLevel);
});

afterEach(() => {
  vi.restoreAllMocks();
  setDataConfig(defaultDataConfig);
});

const regionOrigin = vector.multiply([3, -2], regionSideLength);

const generate = (seed = "seed") => createWorldGenerator(seed)(region).tiles;

describe("createWorldGenerator", () => {
  describe("tiles", () => {
    it("makes a full region of tiles", () => {
      expect(generate()).toHaveLength(regionSideLength ** 2);
    });

    it("makes land where the lake noise reaches the lake level", () => {
      expect(new Set(generate())).toEqual(new Set([tileToId(landTile)]));
    });

    it("makes the biome's lake tile where the lake noise is below the lake level", () => {
      vi.mocked(fbm).mockReturnValue(lakeLevel - 1);

      expect(new Set(generate())).toEqual(new Set([tileToId(lakeTile)]));
    });

    it("makes the stone or ore there is on land, and the biome's tile elsewhere", () => {
      const stone: Tile = "stone";
      vi.mocked(createStoneAt).mockReturnValue(pos =>
        vector.equals(pos, regionOrigin) ? stone : undefined
      );

      const [first, ...rest] = generate();

      expect(first).toBe(tileToId(stone));
      expect(new Set(rest)).toEqual(new Set([tileToId(landTile)]));
    });

    it("leaves stone out from under a lake", () => {
      vi.mocked(fbm).mockReturnValue(lakeLevel - 1);
      vi.mocked(createStoneAt).mockReturnValue(() => "stone");

      expect(new Set(generate())).toEqual(new Set([tileToId(lakeTile)]));
    });

    it("picks the biome's tile for the biome at each tile", () => {
      generate();

      expect(biomeTile).toHaveBeenCalledWith(growBiome);
    });

    it("reads the world position of each tile in the region", () => {
      const biomeAt = vi.fn(() => growBiome);
      vi.mocked(createBiomeAt).mockReturnValue(biomeAt);

      generate();

      expect(biomeAt).toHaveBeenCalledTimes(regionSideLength ** 2);
      expect(biomeAt).toHaveBeenNthCalledWith(1, regionOrigin);
      expect(biomeAt).toHaveBeenNthCalledWith(
        2,
        vector.add(regionOrigin, idxToPos(1, regionSideLength))
      );
    });

    it("is made from the seed it is given", () => {
      generate("a seed");

      expect(createBiomeAt).toHaveBeenCalledWith("a seed");
      expect(createStoneAt).toHaveBeenCalledWith("a seed");
      expect(seededNoise).toHaveBeenCalledWith("a seed", "water");
    });
  });

  describe("structures", () => {
    const structuresOf = (seed = "seed") =>
      createWorldGenerator(seed)(region).structures;

    // Sets what the biomes grow, and where it can be placed.
    const growing = (
      structures: typeof generation.biomes.structures,
      placeableOn = defaultDataConfig.structures.placeableOn
    ) => {
      setDataConfig({
        ...defaultDataConfig,
        generation: {
          ...generation,
          biomes: { ...generation.biomes, structures },
        },
        structures: { ...defaultDataConfig.structures, placeableOn },
      });
    };

    // Has the biome grow its structure on `chance` of its tiles.
    const growsOnChance = (
      chance: number,
      placeableOn?: typeof defaultDataConfig.structures.placeableOn
    ) => {
      growing({ [growBiome]: [{ ...growth, chance }] }, placeableOn);
    };

    beforeEach(() => {
      vi.mocked(biomeTile).mockReturnValue(growTile);
    });

    it("grows one on each tile of a biome it grows in, when the chance is certain", () => {
      growsOnChance(1);

      const structures = structuresOf();

      expect(structures.size).toBe(regionSideLength ** 2);
      for (const structure of structures.values()) {
        expect(structure).toEqual(growth.structure);
      }
    });

    it("grows none when there is no chance", () => {
      growsOnChance(0);

      expect(structuresOf().size).toBe(0);
    });

    it("grows none in a biome it does not grow in", () => {
      growing({});

      expect(structuresOf().size).toBe(0);
    });

    it("grows none on a tile it can't grow on", () => {
      growsOnChance(1, { [growth.structure.type]: [] });

      expect(structuresOf().size).toBe(0);
    });

    it("grows none for a structure with nothing to grow on", () => {
      growsOnChance(1, {});

      expect(structuresOf().size).toBe(0);
    });

    it("grows none on a lake", () => {
      growsOnChance(1);
      vi.mocked(fbm).mockReturnValue(lakeLevel - 1);

      expect(structuresOf().size).toBe(0);
    });

    it("shares the chance between the structures a biome grows", () => {
      const [first, second] = plantTypes;
      growing(
        {
          [growBiome]: [
            { structure: { type: first }, chance: 0.5 },
            { structure: { type: second }, chance: 0.5 },
          ],
        },
        { [first]: [growTile], [second]: [growTile] }
      );

      const grown = [...structuresOf().values()].map(({ type }) => type);

      expect(grown).toHaveLength(regionSideLength ** 2);
      expect(new Set(grown)).toEqual(new Set([first, second]));
    });

    describe("by chance", () => {
      const keysOf = (seed: string, at = region) => [
        ...createWorldGenerator(seed)(at).structures.keys(),
      ];

      beforeEach(() => {
        growsOnChance(0.5);
      });

      it("grows on some tiles and not others", () => {
        const { size } = structuresOf();

        expect(size).toBeGreaterThan(0);
        expect(size).toBeLessThan(regionSideLength ** 2);
      });

      it("grows the same for the same seed and region", () => {
        expect(keysOf("seed")).toEqual(keysOf("seed"));
      });

      it("grows differently for another seed", () => {
        expect(keysOf("seed")).not.toEqual(keysOf("another"));
      });

      it("grows differently in another region", () => {
        expect(keysOf("seed")).not.toEqual(
          keysOf("seed", regionPosToId(unsafeRegionPos([0, 0])))
        );
      });
    });
  });

  describe("before the config is used", () => {
    it("builds nothing until it is first used", () => {
      createWorldGenerator("seed");

      expect(createBiomeAt).not.toHaveBeenCalled();
      expect(createStoneAt).not.toHaveBeenCalled();
    });

    it("builds just once, however often it is used", () => {
      const generator = createWorldGenerator("seed");

      generator(region);
      generator(region);

      expect(createBiomeAt).toHaveBeenCalledOnce();
      expect(createStoneAt).toHaveBeenCalledOnce();
    });

    it("reads the config set by the time it is first used", () => {
      const generator = createWorldGenerator("seed");
      setDataConfig({
        ...defaultDataConfig,
        generation: {
          ...defaultDataConfig.generation,
          lake: { ...generation.lake, level: lakeLevel + 1 },
        },
      });

      const { tiles: made } = generator(region);

      expect(getDataConfig().generation.lake.level).toBe(lakeLevel + 1);
      expect(new Set(made)).toEqual(new Set([tileToId(lakeTile)]));
    });
  });
});
