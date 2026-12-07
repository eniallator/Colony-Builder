import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { facingDirOf, FACINGS } from "../../facing.ts";
import {
  regionPosToId,
  subRegionPosToId,
  worldPosToRegionIds,
} from "../region.ts";
import { StructureStore } from "./store.ts";
import type { RegionStructures, StructureData } from "./types.ts";

const structure: StructureData = { type: "tree", data: undefined };
const otherStructure: StructureData = { type: "cactus", data: undefined };

const [facing] = FACINGS;
const belt = (tiles: number): StructureData => ({
  type: "conveyor",
  data: { facing, length: tiles * defaultDataConfig.world.regionSideLength },
});

const origin = regionPosToId(0, 0);
const other = regionPosToId(-1, 2);

const regionWith = (
  ...entries: [x: number, y: number, data: StructureData][]
): RegionStructures =>
  new Map(entries.map(([x, y, data]) => [subRegionPosToId(x, y), data]));

describe("StructureStore", () => {
  describe("add / optGet / get", () => {
    it("stores and returns the structures of a region by id", () => {
      const store = new StructureStore();
      const first = regionWith([1, 2, structure]);
      const second = regionWith([3, 4, otherStructure]);
      store.add(origin, first);
      store.add(other, second);

      expect(store.get(origin)).toBe(first);
      expect(store.optGet(other)).toBe(second);
    });

    it("overwrites the structures at an id", () => {
      const store = new StructureStore();
      const replacement = regionWith([5, 6, otherStructure]);
      store.add(origin, regionWith([1, 2, structure]));
      store.add(origin, replacement);

      expect(store.get(origin)).toBe(replacement);
    });

    it("returns undefined from optGet when there is no region", () => {
      expect(new StructureStore().optGet(origin)).toBeUndefined();
    });

    it("throws from get when there is no region", () => {
      expect(() => new StructureStore().get(regionPosToId(3, -4))).toThrow(
        "No region exists at 3,-4"
      );
    });
  });

  describe("ids", () => {
    it("lists the ids of its regions", () => {
      const store = new StructureStore();
      store.add(origin, new Map());
      store.add(other, new Map());

      expect([...store.ids]).toEqual([origin, other]);
    });
  });

  describe("addStructure", () => {
    it("puts a structure at a region and sub-region id", () => {
      const store = new StructureStore();
      const sub = subRegionPosToId(1, 2);
      store.addStructure(other, sub, structure);

      expect(store.get(other).get(sub)).toBe(structure);
    });

    it("adds to a region that already has structures", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([0, 0, structure]));
      store.addStructure(origin, subRegionPosToId(1, 1), otherStructure);

      expect(store.get(origin).size).toBe(2);
    });
  });

  describe("addStructureAt", () => {
    it("finds the region containing a negative position", () => {
      const store = new StructureStore();
      store.addStructureAt(
        -0.5,
        -defaultDataConfig.world.regionSideLength - 0.5,
        structure
      );

      expect(store.optGet(regionPosToId(-1, -2))?.size).toBe(1);
    });
  });

  describe("optGetStructure", () => {
    it("returns the structure with its world position", () => {
      const store = new StructureStore();
      const [x, y] = [defaultDataConfig.world.regionSideLength + 2.5, 4];
      store.addStructureAt(x, y, structure);

      const [region, sub] = worldPosToRegionIds(x, y);
      expect(store.optGetStructure(region, sub)).toEqual({
        ...structure,
        worldPos: [x, y],
        bounds: defaultDataConfig.structures.bounds.tree,
      });
    });

    it("returns undefined when there is no structure there", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([1, 1, structure]));

      expect(
        store.optGetStructure(origin, subRegionPosToId(2, 2))
      ).toBeUndefined();
      expect(
        store.optGetStructure(other, subRegionPosToId(1, 1))
      ).toBeUndefined();
    });
  });

  describe("structuresAround", () => {
    const near = [
      defaultDataConfig.world.regionSideLength / 4,
      defaultDataConfig.world.regionSideLength / 4,
    ] as const;
    const behind = [
      -defaultDataConfig.world.regionSideLength / 4,
      -defaultDataConfig.world.regionSideLength / 4,
    ] as const;
    const far = [3 * defaultDataConfig.world.regionSideLength + 1, 0] as const;

    const store = new StructureStore();
    store.addStructureAt(...near, structure);
    store.addStructureAt(...behind, otherStructure);
    store.addStructureAt(...far, structure);

    it("returns the structures of the regions around the position", () => {
      // Two regions across, so regions -1 and 0 in each direction.
      const found = store.structuresAround(
        0,
        0,
        2 * defaultDataConfig.world.regionSideLength
      );

      const [nearRegion, nearSub] = worldPosToRegionIds(...near);
      const [behindRegion, behindSub] = worldPosToRegionIds(...behind);
      expect(found).toHaveLength(2);
      expect(found).toContainEqual({
        ...structure,
        worldPos: near,
        bounds: defaultDataConfig.structures.bounds.tree,
        regionId: nearRegion,
        subRegionId: nearSub,
      });
      expect(found).toContainEqual({
        ...otherStructure,
        worldPos: behind,
        bounds: defaultDataConfig.structures.bounds.cactus,
        regionId: behindRegion,
        subRegionId: behindSub,
      });
    });

    it("leaves out structures in regions that are too far", () => {
      const found = store.structuresAround(
        0,
        0,
        2 * defaultDataConfig.world.regionSideLength
      );

      expect(found.map(({ worldPos }) => worldPos[0])).not.toContain(far[0]);
    });

    it("reaches as far in every direction when the window is centred on a region", () => {
      const reach = 2;
      const centred = new StructureStore();
      const offsets = [-reach, reach].flatMap(dx =>
        [-reach, reach].map(dy => [dx, dy] as const)
      );
      for (const [dx, dy] of offsets) {
        centred.addStructureAt(
          (dx + 0.5) * defaultDataConfig.world.regionSideLength,
          (dy + 0.5) * defaultDataConfig.world.regionSideLength,
          structure
        );
      }

      expect(
        centred.structuresAround(
          defaultDataConfig.world.regionSideLength / 2,
          defaultDataConfig.world.regionSideLength / 2,
          (2 * reach + 1) * defaultDataConfig.world.regionSideLength
        )
      ).toHaveLength(offsets.length);
    });

    it("rounds the side length up to whole regions", () => {
      expect(
        store.structuresAround(
          0,
          0,
          defaultDataConfig.world.regionSideLength + 1
        )
      ).toHaveLength(2);
    });

    it("is empty when no region around has structures", () => {
      expect(
        store.structuresAround(
          100 * defaultDataConfig.world.regionSideLength,
          0,
          2 * defaultDataConfig.world.regionSideLength
        )
      ).toEqual([]);
    });
  });

  describe("structureAt", () => {
    const length = 3;
    const horizontal = facingDirOf[facing].x() !== 0;
    // A point `along` tiles down the belt's axis and `across` it, from `start`.
    const from = (
      start: number,
      along: number,
      across: number = 0
    ): [x: number, y: number] =>
      horizontal
        ? [start + along, start + across]
        : [start + across, start + along];
    // The centre of a belt whose top left is at `start`.
    const centre = (start: number) => from(start, length / 2, 0.5);
    const storeWithBelt = (start = 1) => {
      const store = new StructureStore();
      store.addStructureAt(...centre(start), belt(length));
      return store;
    };

    it("finds the belt covering a position, with where it is", () => {
      const [regionId, subRegionId] = worldPosToRegionIds(...centre(1));

      expect(
        storeWithBelt().structureAt(...from(1, length - 0.5), "conveyor")
      ).toEqual({
        ...belt(length),
        worldPos: centre(1),
        bounds: horizontal
          ? { width: length, height: 1 }
          : { width: 1, height: length },
        regionId,
        subRegionId,
      });
    });

    it("finds nothing past the end of the belt", () => {
      expect(storeWithBelt().structureAt(...from(1, length))).toBeNull();
    });

    it("finds nothing beside the belt", () => {
      expect(storeWithBelt().structureAt(...from(1, 0, 1))).toBeNull();
    });

    it("finds a belt that reaches into a neighbouring region", () => {
      const start = defaultDataConfig.world.regionSideLength - 2;

      expect(
        storeWithBelt(start).structureAt(...from(start, length - 0.5))
      ).not.toBeNull();
    });

    it("keeps the ends of a belt whose centre falls between two steps", () => {
      const step = 1 / defaultDataConfig.world.subRegionSideLength;
      const data = { facing, length: 3 };
      const middle = from(1, 1.5 * step);
      const store = new StructureStore();
      store.addStructureAt(...middle, { type: "conveyor", data });

      expect(
        store.optGetStructure(...worldPosToRegionIds(...middle))?.worldPos
      ).toEqual(middle);
    });

    it("finds only a structure of the type asked for", () => {
      const store = new StructureStore();
      store.addStructureAt(1, 1, structure);

      expect(store.structureAt(1, 1)?.type).toBe(structure.type);
      expect(store.structureAt(1, 1, "conveyor")).toBeNull();
    });

    it("finds nothing when there is no region", () => {
      expect(new StructureStore().structureAt(1, 1)).toBeNull();
    });

    it("finds nothing of a structure taken from its region's map", () => {
      const store = storeWithBelt();
      const [regionId, subRegionId] = worldPosToRegionIds(...centre(1));
      store.get(regionId).delete(subRegionId);

      expect(store.structureAt(...from(1, 0))).toBeNull();
    });

    it("forgets a structure which is deleted", () => {
      const store = storeWithBelt();
      store.deleteStructure(...worldPosToRegionIds(...centre(1)));

      expect(store.structureAt(...from(1, 0))).toBeNull();
    });

    it("forgets the structures of a region which is replaced", () => {
      const store = storeWithBelt();
      store.add(origin, new Map());

      expect(store.structureAt(...from(1, 0))).toBeNull();
    });

    it("forgets the structures of a region which is deleted", () => {
      const store = storeWithBelt();
      store.delete(origin);

      expect(store.structureAt(...from(1, 0))).toBeNull();
    });
  });

  describe("overlaps", () => {
    const start = defaultDataConfig.world.regionSideLength - 1;
    const storeWithBelt = () => {
      const store = new StructureStore();
      // A tile wide, two long, with its top left at `start`.
      store.addStructureAt(
        ...(facingDirOf[facing].x() !== 0
          ? ([start + 1, start + 0.5] as const)
          : ([start + 0.5, start + 1] as const)),
        belt(2)
      );
      return store;
    };
    const tile = { width: 1, height: 1 };

    it("is true of an area sharing part of a structure", () => {
      const store = storeWithBelt();

      expect(store.overlaps(Vector.create(start, start), tile)).toBe(true);
    });

    it("is false of an area which only touches one", () => {
      expect(
        storeWithBelt().overlaps(Vector.create(start - 0.5, start + 0.5), tile)
      ).toBe(false);
    });

    it("is false where there is nothing", () => {
      expect(new StructureStore().overlaps(Vector.zero(2), tile)).toBe(false);
    });
  });

  describe("delete / deleteStructure", () => {
    it("removes a region and reports whether it existed", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([1, 2, structure]));

      expect(store.delete(origin)).toBe(true);
      expect(store.delete(origin)).toBe(false);
      expect(store.optGet(origin)).toBeUndefined();
    });

    it("removes one structure and reports whether it existed", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([1, 2, structure], [3, 4, otherStructure]));

      expect(store.deleteStructure(origin, subRegionPosToId(1, 2))).toBe(true);
      expect(store.deleteStructure(origin, subRegionPosToId(1, 2))).toBe(false);
      expect(store.get(origin).size).toBe(1);
    });

    it("reports false for a region that does not exist", () => {
      expect(
        new StructureStore().deleteStructure(origin, subRegionPosToId(1, 2))
      ).toBe(false);
    });
  });

  describe("dirty regions", () => {
    const sub = subRegionPosToId(1, 2);

    const cleanStoreWith = (
      ...entries: [reg: typeof origin, structures: RegionStructures][]
    ) => {
      const store = new StructureStore();
      for (const [reg, structures] of entries) store.add(reg, structures);
      store.flushDirtyRegions();
      return store;
    };

    it("marks a region dirty when it is added", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([1, 2, structure]));

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks a region dirty when it replaces an existing one", () => {
      const store = cleanStoreWith([origin, regionWith([1, 2, structure])]);
      store.add(origin, regionWith([3, 4, otherStructure]));

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("leaves a region clean when it is added as not dirty", () => {
      const store = new StructureStore();
      const structures = regionWith([1, 2, structure]);
      store.add(origin, structures, false);

      expect(store.flushDirtyRegions()).toEqual([]);
      expect(store.get(origin)).toBe(structures);
    });

    it("keeps a region dirty that is added as not dirty over a dirty one", () => {
      const store = new StructureStore();
      store.add(origin, regionWith([1, 2, structure]));
      store.add(origin, regionWith([3, 4, otherStructure]), false);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks only the region a structure is added to", () => {
      const store = cleanStoreWith([origin, new Map()], [other, new Map()]);
      store.addStructure(other, sub, structure);

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks a region that did not exist when a structure is added to it", () => {
      const store = new StructureStore();
      store.addStructure(other, sub, structure);

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks the region a structure is added to by world position", () => {
      const store = cleanStoreWith([origin, new Map()], [other, new Map()]);
      store.addStructureAt(
        -0.5,
        2 * defaultDataConfig.world.regionSideLength + 0.5,
        structure
      );

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks a region dirty when one of its structures is deleted", () => {
      const store = cleanStoreWith(
        [origin, regionWith([1, 2, structure])],
        [other, regionWith([1, 2, structure])]
      );
      store.deleteStructure(origin, sub);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks a region dirty when it is deleted", () => {
      const store = cleanStoreWith([origin, regionWith([1, 2, structure])]);
      store.delete(origin);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks nothing dirty when deleting a region that does not exist", () => {
      const store = cleanStoreWith([origin, regionWith([1, 2, structure])]);

      expect(store.delete(other)).toBe(false);
      expect(store.flushDirtyRegions()).toEqual([]);
    });

    it("marks nothing dirty when deleting a structure that is not there", () => {
      const store = cleanStoreWith([origin, regionWith([1, 2, structure])]);

      expect(store.deleteStructure(origin, subRegionPosToId(9, 9))).toBe(false);
      expect(store.deleteStructure(other, sub)).toBe(false);
      expect(store.flushDirtyRegions()).toEqual([]);
    });

    it("does not mark anything dirty when reading", () => {
      const store = cleanStoreWith([origin, regionWith([1, 2, structure])]);

      store.optGet(origin);
      store.get(origin);
      store.optGetStructure(origin, sub);
      store.structuresAround(0, 0, defaultDataConfig.world.regionSideLength);
      store.structureAt(1.5, 1.5);
      store.ids.toArray();

      expect(store.flushDirtyRegions()).toEqual([]);
    });
  });
});
