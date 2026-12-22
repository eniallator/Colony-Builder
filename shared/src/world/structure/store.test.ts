import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { unsafeBounds } from "../../geometry/bounds/index.ts";
import { FACINGS, facingToVec } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import {
  regionPosToId,
  unsafeRegionPos,
  worldPosToRegionIds,
} from "../space/region.ts";
import { subTilePosToId, unsafeSubTilePos } from "../space/sub-tile.ts";
import { TileIndex } from "../space/tile-index.ts";
import { StructureStore } from "./store.ts";
import {
  conduitTypes,
  type RegionStructures,
  type StructureData,
} from "./types.ts";

const structure: StructureData = { type: "tree" };
const otherStructure: StructureData = { type: "cactus" };

const [facing] = FACINGS;
const [conduit] = conduitTypes;
const belt = (tiles: number): StructureData => ({
  type: conduit,
  data: { facing, length: tiles * defaultDataConfig.world.regionSideLength },
});

const origin = regionPosToId(unsafeRegionPos([0, 0]));
const other = regionPosToId(unsafeRegionPos([-1, 2]));

const regionWith = (
  ...entries: [pos: Pos, data: StructureData][]
): RegionStructures =>
  new Map(
    entries.map(([pos, data]) => [subTilePosToId(unsafeSubTilePos(pos)), data])
  );

describe("StructureStore", () => {
  describe("add / optGet / get", () => {
    it("stores and returns the structures of a region by id", () => {
      const store = new StructureStore(new TileIndex());
      const first = regionWith([[1, 2], structure]);
      const second = regionWith([[3, 4], otherStructure]);
      store.add(origin, first);
      store.add(other, second);

      expect(store.get(origin)).toBe(first);
      expect(store.optGet(other)).toBe(second);
    });

    it("overwrites the structures at an id", () => {
      const store = new StructureStore(new TileIndex());
      const replacement = regionWith([[5, 6], otherStructure]);
      store.add(origin, regionWith([[1, 2], structure]));
      store.add(origin, replacement);

      expect(store.get(origin)).toBe(replacement);
    });

    it("returns undefined from optGet when there is no region", () => {
      expect(
        new StructureStore(new TileIndex()).optGet(origin)
      ).toBeUndefined();
    });

    it("throws from get when there is no region", () => {
      expect(() =>
        new StructureStore(new TileIndex()).get(
          regionPosToId(unsafeRegionPos([3, -4]))
        )
      ).toThrow("No region exists at 3,-4");
    });
  });

  describe("ids", () => {
    it("lists the ids of its regions", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, new Map());
      store.add(other, new Map());

      expect([...store.ids]).toEqual([origin, other]);
    });
  });

  describe("addStructure", () => {
    it("puts a structure at a region and sub-tile id", () => {
      const store = new StructureStore(new TileIndex());
      const sub = subTilePosToId(unsafeSubTilePos([1, 2]));
      store.addStructure(other, sub, structure);

      expect(store.get(other).get(sub)).toBe(structure);
    });

    it("adds to a region that already has structures", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, regionWith([[0, 0], structure]));
      store.addStructure(
        origin,
        subTilePosToId(unsafeSubTilePos([1, 1])),
        otherStructure
      );

      expect(store.get(origin).size).toBe(2);
    });
  });

  describe("addStructureAt", () => {
    it("finds the region containing a negative position", () => {
      const store = new StructureStore(new TileIndex());
      store.addStructureAt(
        [-0.5, -defaultDataConfig.world.regionSideLength - 0.5],
        structure
      );

      expect(store.optGet(regionPosToId(unsafeRegionPos([-1, -2])))?.size).toBe(
        1
      );
    });
  });

  describe("optGetStructure", () => {
    it("returns the structure with its world position", () => {
      const store = new StructureStore(new TileIndex());
      const pos: Pos = [defaultDataConfig.world.regionSideLength + 2.5, 4];
      store.addStructureAt(pos, structure);

      const [region, sub] = worldPosToRegionIds(pos);
      expect(store.optGetStructure(region, sub)).toEqual({
        ...structure,
        worldPos: pos,
        bounds: defaultDataConfig.structures.bounds.tree,
      });
    });

    it("returns undefined when there is no structure there", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, regionWith([[1, 1], structure]));

      expect(
        store.optGetStructure(origin, subTilePosToId(unsafeSubTilePos([2, 2])))
      ).toBeUndefined();
      expect(
        store.optGetStructure(other, subTilePosToId(unsafeSubTilePos([1, 1])))
      ).toBeUndefined();
    });
  });

  describe("structuresAround", () => {
    const near: Pos = [
      defaultDataConfig.world.regionSideLength / 4,
      defaultDataConfig.world.regionSideLength / 4,
    ];
    const behind: Pos = [
      -defaultDataConfig.world.regionSideLength / 4,
      -defaultDataConfig.world.regionSideLength / 4,
    ];
    const far: Pos = [3 * defaultDataConfig.world.regionSideLength + 1, 0];

    const store = new StructureStore(new TileIndex());
    store.addStructureAt(near, structure);
    store.addStructureAt(behind, otherStructure);
    store.addStructureAt(far, structure);

    it("returns the structures of the regions around the position", () => {
      // Two regions across, so regions -1 and 0 in each direction.
      const found = store.structuresAround(
        [0, 0],
        2 * defaultDataConfig.world.regionSideLength
      );

      const [nearRegion, nearSub] = worldPosToRegionIds(near);
      const [behindRegion, behindSub] = worldPosToRegionIds(behind);
      expect(found).toHaveLength(2);
      expect(found).toContainEqual({
        ...structure,
        worldPos: near,
        bounds: defaultDataConfig.structures.bounds.tree,
        domain: "structure",
        regionId: nearRegion,
        subTileId: nearSub,
      });
      expect(found).toContainEqual({
        ...otherStructure,
        worldPos: behind,
        bounds: defaultDataConfig.structures.bounds.cactus,
        domain: "structure",
        regionId: behindRegion,
        subTileId: behindSub,
      });
    });

    it("leaves out structures in regions that are too far", () => {
      const found = store.structuresAround(
        [0, 0],
        2 * defaultDataConfig.world.regionSideLength
      );

      expect(found.map(({ worldPos }) => worldPos)).not.toContainEqual(far);
    });

    it("reaches as far in every direction when the window is centred on a region", () => {
      const reach = 2;
      const centred = new StructureStore(new TileIndex());
      const offsets = [-reach, reach].flatMap(dx =>
        [-reach, reach].map((dy): Pos => [dx, dy])
      );
      for (const offset of offsets) {
        centred.addStructureAt(
          pipe(
            offset,
            vector.add(0.5),
            vector.multiply(defaultDataConfig.world.regionSideLength)
          ),
          structure
        );
      }

      expect(
        centred.structuresAround(
          [
            defaultDataConfig.world.regionSideLength / 2,
            defaultDataConfig.world.regionSideLength / 2,
          ],
          (2 * reach + 1) * defaultDataConfig.world.regionSideLength
        )
      ).toHaveLength(offsets.length);
    });

    it("rounds the side length up to whole regions", () => {
      expect(
        store.structuresAround(
          [0, 0],
          defaultDataConfig.world.regionSideLength + 1
        )
      ).toHaveLength(2);
    });

    it("is empty when no region around has structures", () => {
      expect(
        store.structuresAround(
          [100 * defaultDataConfig.world.regionSideLength, 0],
          2 * defaultDataConfig.world.regionSideLength
        )
      ).toEqual([]);
    });
  });

  describe("structureAt", () => {
    const length = 3;
    const horizontal = facingToVec[facing][0] !== 0;
    // A point `along` tiles down the belt's axis and `across` it, from `start`.
    const from = (start: number, along: number, across: number = 0): Pos =>
      horizontal
        ? [start + along, start + across]
        : [start + across, start + along];
    // The centre of a belt whose top left is at `start`.
    const centre = (start: number) => from(start, length / 2, 0.5);
    const storeWithBelt = (start = 1) => {
      const store = new StructureStore(new TileIndex());
      store.addStructureAt(centre(start), belt(length));
      return store;
    };

    it("finds the belt covering a position, with where it is", () => {
      const [regionId, subTileId] = worldPosToRegionIds(centre(1));

      expect(
        storeWithBelt().structureAt(from(1, length - 0.5), conduit)
      ).toEqual({
        ...belt(length),
        worldPos: centre(1),
        bounds: unsafeBounds(horizontal ? [length, 1] : [1, length]),
        domain: "structure",
        regionId,
        subTileId,
      });
    });

    it("finds nothing past the end of the belt", () => {
      expect(storeWithBelt().structureAt(from(1, length))).toBeNull();
    });

    it("finds nothing beside the belt", () => {
      expect(storeWithBelt().structureAt(from(1, 0, 1))).toBeNull();
    });

    it("finds a belt that reaches into a neighbouring region", () => {
      const start = defaultDataConfig.world.regionSideLength - 2;

      expect(
        storeWithBelt(start).structureAt(from(start, length - 0.5))
      ).not.toBeNull();
    });

    it("keeps the ends of a belt whose centre falls between two steps", () => {
      const step = 1 / defaultDataConfig.world.subTileSideLength;
      const data = { facing, length: 3 };
      const middle = from(1, 1.5 * step);
      const store = new StructureStore(new TileIndex());
      store.addStructureAt(middle, { type: conduit, data });

      expect(
        store.optGetStructure(...worldPosToRegionIds(middle))?.worldPos
      ).toEqual(middle);
    });

    it("finds only a structure of the type asked for", () => {
      const store = new StructureStore(new TileIndex());
      store.addStructureAt([1, 1], structure);

      expect(store.structureAt([1, 1])?.type).toBe(structure.type);
      expect(store.structureAt([1, 1], conduit)).toBeNull();
    });

    it("finds nothing when there is no region", () => {
      expect(
        new StructureStore(new TileIndex()).structureAt([1, 1])
      ).toBeNull();
    });

    it("finds nothing of a structure taken from its region's map", () => {
      const store = storeWithBelt();
      const [regionId, subTileId] = worldPosToRegionIds(centre(1));
      store.get(regionId).delete(subTileId);

      expect(store.structureAt(from(1, 0))).toBeNull();
    });

    it("forgets a structure which is deleted", () => {
      const store = storeWithBelt();
      store.deleteStructure(...worldPosToRegionIds(centre(1)));

      expect(store.structureAt(from(1, 0))).toBeNull();
    });

    it("forgets the structures of a region which is replaced", () => {
      const store = storeWithBelt();
      store.add(origin, new Map());

      expect(store.structureAt(from(1, 0))).toBeNull();
    });

    it("forgets the structures of a region which is deleted", () => {
      const store = storeWithBelt();
      store.delete(origin);

      expect(store.structureAt(from(1, 0))).toBeNull();
    });
  });

  describe("delete / deleteStructure", () => {
    it("removes a region and reports whether it existed", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, regionWith([[1, 2], structure]));

      expect(store.delete(origin)).toBe(true);
      expect(store.delete(origin)).toBe(false);
      expect(store.optGet(origin)).toBeUndefined();
    });

    it("removes one structure and reports whether it existed", () => {
      const store = new StructureStore(new TileIndex());
      store.add(
        origin,
        regionWith([[1, 2], structure], [[3, 4], otherStructure])
      );

      expect(
        store.deleteStructure(origin, subTilePosToId(unsafeSubTilePos([1, 2])))
      ).toBe(true);
      expect(
        store.deleteStructure(origin, subTilePosToId(unsafeSubTilePos([1, 2])))
      ).toBe(false);
      expect(store.get(origin).size).toBe(1);
    });

    it("reports false for a region that does not exist", () => {
      expect(
        new StructureStore(new TileIndex()).deleteStructure(
          origin,
          subTilePosToId(unsafeSubTilePos([1, 2]))
        )
      ).toBe(false);
    });
  });

  describe("dirty regions", () => {
    const sub = subTilePosToId(unsafeSubTilePos([1, 2]));

    const cleanStoreWith = (
      ...entries: [reg: typeof origin, structures: RegionStructures][]
    ) => {
      const store = new StructureStore(new TileIndex());
      for (const [reg, structures] of entries) store.add(reg, structures);
      store.flushDirtyRegions();
      return store;
    };

    it("marks a region dirty when it is added", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, regionWith([[1, 2], structure]));

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks a region dirty when it replaces an existing one", () => {
      const store = cleanStoreWith([origin, regionWith([[1, 2], structure])]);
      store.add(origin, regionWith([[3, 4], otherStructure]));

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("leaves a region clean when it is added as not dirty", () => {
      const store = new StructureStore(new TileIndex());
      const structures = regionWith([[1, 2], structure]);
      store.add(origin, structures, false);

      expect(store.flushDirtyRegions()).toEqual([]);
      expect(store.get(origin)).toBe(structures);
    });

    it("keeps a region dirty that is added as not dirty over a dirty one", () => {
      const store = new StructureStore(new TileIndex());
      store.add(origin, regionWith([[1, 2], structure]));
      store.add(origin, regionWith([[3, 4], otherStructure]), false);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks only the region a structure is added to", () => {
      const store = cleanStoreWith([origin, new Map()], [other, new Map()]);
      store.addStructure(other, sub, structure);

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks a region that did not exist when a structure is added to it", () => {
      const store = new StructureStore(new TileIndex());
      store.addStructure(other, sub, structure);

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks the region a structure is added to by world position", () => {
      const store = cleanStoreWith([origin, new Map()], [other, new Map()]);
      store.addStructureAt(
        [-0.5, 2 * defaultDataConfig.world.regionSideLength + 0.5],
        structure
      );

      expect(store.flushDirtyRegions()).toEqual([other]);
    });

    it("marks a region dirty when one of its structures is deleted", () => {
      const store = cleanStoreWith(
        [origin, regionWith([[1, 2], structure])],
        [other, regionWith([[1, 2], structure])]
      );
      store.deleteStructure(origin, sub);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks a region dirty when it is deleted", () => {
      const store = cleanStoreWith([origin, regionWith([[1, 2], structure])]);
      store.delete(origin);

      expect(store.flushDirtyRegions()).toEqual([origin]);
    });

    it("marks nothing dirty when deleting a region that does not exist", () => {
      const store = cleanStoreWith([origin, regionWith([[1, 2], structure])]);

      expect(store.delete(other)).toBe(false);
      expect(store.flushDirtyRegions()).toEqual([]);
    });

    it("marks nothing dirty when deleting a structure that is not there", () => {
      const store = cleanStoreWith([origin, regionWith([[1, 2], structure])]);

      expect(
        store.deleteStructure(origin, subTilePosToId(unsafeSubTilePos([9, 9])))
      ).toBe(false);
      expect(store.deleteStructure(other, sub)).toBe(false);
      expect(store.flushDirtyRegions()).toEqual([]);
    });

    it("does not mark anything dirty when reading", () => {
      const store = cleanStoreWith([origin, regionWith([[1, 2], structure])]);

      store.optGet(origin);
      store.get(origin);
      store.optGetStructure(origin, sub);
      store.structuresAround([0, 0], defaultDataConfig.world.regionSideLength);
      store.structureAt([1.5, 1.5]);
      store.ids.toArray();

      expect(store.flushDirtyRegions()).toEqual([]);
    });
  });
});
