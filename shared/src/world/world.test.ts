import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { EntityStore } from "./entity/index.ts";
import {
  regionPosToId,
  unsafeRegionPos,
  type RegionId,
} from "./space/region.ts";
import { StructureStore } from "./structure/index.ts";
import {
  TerrainStore,
  tiles,
  tileToId,
  type RegionTiles,
  type Tile,
} from "./terrain/index.ts";
import { World } from "./world.ts";
import { flatGenerator } from "#test/world";

// What the flat generator makes every region of.
const [generatedTile, otherTile] = tiles;

const flatTiles = (tile: Tile): RegionTiles =>
  Array.from({ length: defaultDataConfig.world.regionSideLength ** 2 }, () =>
    tileToId(tile)
  );

describe("World", () => {
  it("exposes an entity, terrain and structure store", () => {
    const world = new World();

    expect(world.entities).toBeInstanceOf(EntityStore);
    expect(world.terrain).toBeInstanceOf(TerrainStore);
    expect(world.structures).toBeInstanceOf(StructureStore);
  });

  describe("entitiesAround", () => {
    it("returns the indexed entities near the position", () => {
      const world = new World();
      const near = world.entities.spawn({ position: [1, 1] });
      world.entities.spawn({
        position: [defaultDataConfig.world.regionSideLength * 10, 0],
      });
      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3)).toEqual([near]);
    });

    it("only returns entities that have the given components", () => {
      const world = new World();
      world.entities.spawn({ position: [1, 1] });
      const conveyable = world.entities.spawn({
        position: [2, 2],
        conveyable: true,
      });
      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3, ["conveyable"])).toEqual([
        conveyable,
      ]);
    });

    it("leaves out entities despawned since the index was built", () => {
      const world = new World();
      const gone = world.entities.spawn({ position: [1, 1] });
      const kept = world.entities.spawn({ position: [2, 2] });
      world.indexEntities();

      world.entities.despawn(gone);

      expect(world.entitiesAround([0, 0], 3)).toEqual([kept]);
    });
  });

  describe("indexEntities", () => {
    const farAway: Pos = [defaultDataConfig.world.regionSideLength * 10, 0];

    it("moves an entity to the region it has moved into, leaving the others", () => {
      const world = new World();
      const mover = world.entities.spawn({ position: [1, 1] });
      const stayer = world.entities.spawn({ position: [2, 2] });
      world.indexEntities();

      world.entities.add(mover, "position", farAway);
      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3)).toEqual([stayer]);
      expect(world.entitiesAround(farAway, 3)).toEqual([mover]);
    });

    it("keeps an entity which moves within its region", () => {
      const world = new World();
      const id = world.entities.spawn({ position: [1, 1] });
      world.indexEntities();

      world.entities.add(id, "position", [2, 2]);
      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3)).toEqual([id]);
    });

    it("forgets an entity which has gone", () => {
      const world = new World();
      const id = world.entities.spawn({ position: [1, 1] });
      world.indexEntities();

      world.entities.despawn(id);
      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3)).toEqual([]);
    });

    it("files only the entities it is given", () => {
      const world = new World();
      const given = world.entities.spawn({ position: [1, 1] });
      world.entities.spawn({ position: [2, 2] });

      world.indexEntities([given]);

      expect(world.entitiesAround([0, 0], 3)).toEqual([given]);
    });

    it("files the entities changed since the last flush when given none", () => {
      const world = new World();
      world.entities.spawn({ position: [1, 1] });
      world.entities.flushDirtyEntities();
      const changed = world.entities.spawn({ position: [2, 2] });

      world.indexEntities();

      expect(world.entitiesAround([0, 0], 3)).toEqual([changed]);
    });
  });

  describe("loadWorld", () => {
    const half = defaultDataConfig.world.loadedSideLength / 2;

    it("returns the ids of the square of regions around the position", () => {
      const ids = new World().loadWorld([0, 0], flatGenerator);

      expect(ids).toHaveLength(defaultDataConfig.world.loadedSideLength ** 2);
      expect(ids).toContain(regionPosToId(unsafeRegionPos([-half, -half])));
      expect(ids).toContain(
        regionPosToId(unsafeRegionPos([half - 1, half - 1]))
      );
      expect(ids).not.toContain(regionPosToId(unsafeRegionPos([half, 0])));
      expect(ids).not.toContain(regionPosToId(unsafeRegionPos([0, -half - 1])));
    });

    it("centres the square on the region containing the position", () => {
      const ids = new World().loadWorld(
        [
          2.5 * defaultDataConfig.world.regionSideLength,
          -0.5 * defaultDataConfig.world.regionSideLength,
        ],
        flatGenerator
      );

      expect(ids).toContain(
        regionPosToId(unsafeRegionPos([2 - half, -1 - half]))
      );
      expect(ids).toContain(
        regionPosToId(unsafeRegionPos([2 + half - 1, -1 + half - 1]))
      );
      expect(ids).not.toContain(regionPosToId(unsafeRegionPos([2 + half, -1])));
    });

    it("loads the generated tiles of every region it returns", () => {
      const world = new World();

      const ids = world.loadWorld([0, 0], flatGenerator);

      expect(world.terrain.ids.toArray()).toEqual(ids);
      for (const id of ids) {
        expect(world.terrain.get(id)).toEqual(flatTiles(generatedTile));
      }
    });

    it("keeps regions that already exist", () => {
      const world = new World();
      const existing = flatTiles(otherTile);
      world.terrain.add(regionPosToId(unsafeRegionPos([0, 0])), existing);

      world.loadWorld([0, 0], flatGenerator);

      expect(world.terrain.get(regionPosToId(unsafeRegionPos([0, 0])))).toBe(
        existing
      );
    });

    it("only calls the generator for regions that do not exist yet", () => {
      const world = new World();
      world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        flatTiles(otherTile)
      );
      const generated: RegionId[] = [];

      world.loadWorld([0, 0], id => {
        generated.push(id);
        return flatGenerator(id);
      });

      expect(generated).toHaveLength(
        defaultDataConfig.world.loadedSideLength ** 2 - 1
      );
      expect(generated).not.toContain(regionPosToId(unsafeRegionPos([0, 0])));
    });

    it("returns the same ids when called again", () => {
      const world = new World();

      expect(world.loadWorld([0, 0], flatGenerator)).toEqual(
        world.loadWorld([0, 0], flatGenerator)
      );
    });

    it("only adds the new regions when the position moves", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);

      world.loadWorld(
        [defaultDataConfig.world.regionSideLength, 0],
        flatGenerator
      );

      expect(world.terrain.ids.toArray()).toHaveLength(
        defaultDataConfig.world.loadedSideLength *
          (defaultDataConfig.world.loadedSideLength + 1)
      );
    });
  });

  describe("flushAllDirtyRegions", () => {
    const dirtyAfter = (world: World) => new Set(world.flushAllDirtyRegions());

    it("leaves the regions it generates clean", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);

      expect(world.flushAllDirtyRegions()).toEqual([]);
    });

    it("keeps a region dirty when loading around it", () => {
      const world = new World();
      const id = regionPosToId(unsafeRegionPos([0, 0]));
      world.terrain.add(id, flatTiles(otherTile));
      world.loadWorld([0, 0], flatGenerator);

      expect(dirtyAfter(world)).toEqual(new Set([id]));
    });

    it("includes the regions of both stores when they differ", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);
      world.terrain.addTile([1, 1], tileToId(otherTile));
      world.structures.addStructureAt(
        [defaultDataConfig.world.regionSideLength + 1.5, 1.5],
        { type: "tree" }
      );

      expect(dirtyAfter(world)).toEqual(
        new Set([
          regionPosToId(unsafeRegionPos([0, 0])),
          regionPosToId(unsafeRegionPos([1, 0])),
        ])
      );
    });

    it("clears both stores", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);
      world.terrain.addTile([1, 1], tileToId(otherTile));
      world.structures.addStructureAt([1.5, 1.5], { type: "tree" });
      world.flushAllDirtyRegions();

      expect(world.flushAllDirtyRegions()).toEqual([]);
    });

    it("leaves the regions of an applied snapshot clean", () => {
      const source = new World();
      const ids = source.loadWorld([0, 0], flatGenerator);
      const target = new World();

      target.applySnapshot(source.takeSnapshot(ids));

      expect(target.flushAllDirtyRegions()).toEqual([]);
      expect(target.terrain.ids.toArray()).toEqual(ids);
    });

    it("includes the regions that were unloaded and not the ones kept", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);
      world.flushAllDirtyRegions();

      const unloaded = world.unloadOutside(unsafeRegionPos([0, 0]), 2);

      expect(unloaded.length).toBeGreaterThan(0);
      expect(dirtyAfter(world)).toEqual(new Set(unloaded));
      expect(world.terrain.ids.toArray().length).toBeGreaterThan(0);
    });

    it("keeps an unloaded region dirty when it is generated again", () => {
      const world = new World();
      world.loadWorld([0, 0], flatGenerator);
      world.flushAllDirtyRegions();
      const unloaded = world.unloadOutside(unsafeRegionPos([0, 0]), 2);

      world.loadWorld([0, 0], flatGenerator);

      expect(dirtyAfter(world)).toEqual(new Set(unloaded));
    });
  });

  describe("trackChanges", () => {
    const changeEverything = (world: World) => {
      world.entities.spawn({ position: [0, 0] });
      world.loadWorld([0, 0], flatGenerator);
      world.terrain.addTile([0, 0], tileToId(otherTile));
      world.structures.addStructureAt([1, 1], { type: "tree" });
    };

    it("tracks changes to every store by default", () => {
      const world = new World();

      changeEverything(world);

      expect(world.entities.flushDirtyEntities()).toHaveLength(1);
      expect(world.terrain.flushDirtyRegions()).toHaveLength(1);
      expect(world.structures.flushDirtyRegions()).toHaveLength(1);
    });

    it("tracks nothing in any store when turned off", () => {
      const world = new World({ trackChanges: false });

      changeEverything(world);

      expect(world.entities.flushDirtyEntities()).toEqual([]);
      expect(world.flushAllDirtyRegions()).toEqual([]);
    });
  });
});
