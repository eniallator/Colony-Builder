import {
  defaultWorldConfig,
  getWorldConfig,
  idxToPos,
  regionPosToId,
  setWorldConfig,
  tiles,
  tileToId,
  unsafeRegionPos,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { biomeTile, createBiomeAt } from "./biome.ts";
import { byChance } from "./chance.ts";
import { createLakeTileAt } from "./lake.ts";
import { lakesideGrowths } from "./lakeside.ts";
import { fbm, seededNoise } from "./noise.ts";
import { createStoneAt } from "./stone.ts";
import { createWorldGenerator } from "./worldGenerator.ts";

// What each pass makes is not under test here, only how they are put together.
vi.mock("./biome.ts", () => ({ biomeTile: vi.fn(), createBiomeAt: vi.fn() }));
vi.mock("./chance.ts", () => ({ byChance: vi.fn() }));
vi.mock("./lake.ts", () => ({ createLakeTileAt: vi.fn() }));
vi.mock("./lakeside.ts", () => ({ lakesideGrowths: vi.fn() }));
vi.mock("./noise.ts", () => ({ fbm: vi.fn(), seededNoise: vi.fn() }));
vi.mock("./stone.ts", () => ({ createStoneAt: vi.fn() }));

const { generation, world } = defaultWorldConfig;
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
  defaultWorldConfig.structures.placeableOn[growth.structure.type] ?? [];
const [lakeTile = raise(new Error("The biome has no lakes"))] =
  generation.biomes.definitions[growBiome].lakeTiles;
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
  vi.mocked(createLakeTileAt)
    .mockReset()
    .mockReturnValue(() => lakeTile);
  vi.mocked(lakesideGrowths).mockReset().mockReturnValue([]);
  // The first of the options, whatever is rolled.
  vi.mocked(byChance)
    .mockReset()
    .mockImplementation(options => options[0]);
});

afterEach(() => {
  vi.restoreAllMocks();
  setWorldConfig(defaultWorldConfig);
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
      expect(createLakeTileAt).toHaveBeenCalledWith("a seed");
    });
  });

  describe("structures", () => {
    const structuresOf = (seed = "seed") =>
      createWorldGenerator(seed)(region).structures;

    // Sets what the biomes grow, and where it can be placed.
    const growing = (
      structures: typeof generation.biomes.structures,
      placeableOn = defaultWorldConfig.structures.placeableOn
    ) => {
      setWorldConfig({
        ...defaultWorldConfig,
        generation: {
          ...generation,
          biomes: { ...generation.biomes, structures },
        },
        structures: { ...defaultWorldConfig.structures, placeableOn },
      });
    };

    // Has the biome grow its structure.
    const grows = (
      placeableOn?: typeof defaultWorldConfig.structures.placeableOn
    ) => {
      growing({ [growBiome]: [growth] }, placeableOn);
    };

    beforeEach(() => {
      vi.mocked(biomeTile).mockReturnValue(growTile);
    });

    it("grows one on each tile of a biome it grows in, when chance picks it", () => {
      grows();

      const structures = structuresOf();

      expect(structures.size).toBe(regionSideLength ** 2);
      for (const structure of structures.values()) {
        expect(structure).toEqual(growth.structure);
      }
    });

    it("rolls between the biome's growths", () => {
      grows();

      structuresOf();

      expect(byChance).toHaveBeenCalledWith([growth], expect.any(Number));
    });

    it("grows none when chance picks none", () => {
      grows();
      vi.mocked(byChance).mockReturnValue(undefined);

      expect(structuresOf().size).toBe(0);
    });

    it("grows none in a biome it does not grow in", () => {
      growing({});

      expect(structuresOf().size).toBe(0);
    });

    it("grows none on a tile it can't grow on", () => {
      grows({ [growth.structure.type]: [] });

      expect(structuresOf().size).toBe(0);
    });

    it("grows none for a structure with nothing to grow on", () => {
      grows({});

      expect(structuresOf().size).toBe(0);
    });

    it("grows none on a lake", () => {
      grows();
      vi.mocked(fbm).mockReturnValue(lakeLevel - 1);

      expect(structuresOf().size).toBe(0);
    });

    describe("beside lakes", () => {
      const sprout = {
        type: "obsidian",
        chance: 0.5,
        sproutChance: 0.1,
      } as const;

      beforeEach(() => {
        vi.mocked(lakesideGrowths).mockReturnValue([sprout]);
      });

      it("grows what can grow there", () => {
        growing({});

        const structures = [...structuresOf().values()];

        expect(structures).toHaveLength(regionSideLength ** 2);
        expect(structures[0]).toEqual({ type: sprout.type });
      });

      it("lets what the biome grows come first", () => {
        grows();

        expect([...structuresOf().values()][0]).toEqual(growth.structure);
      });

      it("looks at each tile, and past the region's edges", () => {
        const biomeAt = vi.fn(() => growBiome);
        vi.mocked(createBiomeAt).mockReturnValue(biomeAt);
        growing({});

        structuresOf();

        const [pos, tileAt] = vi.mocked(lakesideGrowths).mock.calls[0] ?? [];
        expect(pos).toEqual(regionOrigin);
        biomeAt.mockClear();
        expect(tileAt?.(regionOrigin)).toBe(growTile);
        expect(biomeAt).not.toHaveBeenCalled();

        const outside: Pos = vector.sub(regionOrigin, [1, 0]);
        expect(tileAt?.(outside)).toBe(growTile);
        expect(biomeAt).toHaveBeenCalledWith(outside);
      });
    });

    describe("by seed", () => {
      const keysOf = (seed: string, at = region) => [
        ...createWorldGenerator(seed)(at).structures.keys(),
      ];

      beforeEach(() => {
        grows();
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
      setWorldConfig({
        ...defaultWorldConfig,
        generation: {
          ...defaultWorldConfig.generation,
          lake: { ...generation.lake, level: lakeLevel + 1 },
        },
      });

      const { tiles: made } = generator(region);

      expect(getWorldConfig().generation.lake.level).toBe(lakeLevel + 1);
      expect(new Set(made)).toEqual(new Set([tileToId(lakeTile)]));
    });
  });
});
