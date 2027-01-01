import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { EntityStore } from "./entity/index.ts";
import {
  regionPosToId,
  unsafeRegionPos,
  type RegionId,
} from "./space/region.ts";
import { subTilePosToId, unsafeSubTilePos } from "./space/sub-tile.ts";
import { StructureStore } from "./structure/index.ts";
import {
  TerrainStore,
  tiles,
  tileToId,
  type RegionTiles,
  type Tile,
} from "./terrain/index.ts";
import { World } from "./world.ts";
import { entityComponents } from "#test/entity";
import { flatGenerator } from "#test/world";

// What the flat generator makes every region of.
const [generatedTile, otherTile] = tiles;

const flatTiles = (tile: Tile): RegionTiles =>
  Array.from({ length: defaultWorldConfig.world.regionSideLength ** 2 }, () =>
    tileToId(tile)
  );

describe("World unloading", () => {
  const { regionSideLength } = defaultWorldConfig.world;
  const centre = unsafeRegionPos([0, 0]);
  const near: Pos = [0, 0];
  const far: Pos = [regionSideLength * 10, 0];
  const nearId = regionPosToId(centre);
  const farId = regionPosToId(unsafeRegionPos([10, 0]));

  const populated = () => {
    const world = new World();
    world.loadRegions([nearId, farId], flatGenerator);
    const [kept, dropped] = [near, far].map(position =>
      world.entities.spawn(entityComponents({ position }))
    );
    return { world, kept, dropped };
  };

  it("drops the regions outside a square, and what is in them", () => {
    const { world, kept, dropped } = populated();

    expect(world.unloadOutside(centre, 2)).toEqual([farId]);

    expect([...world.terrain.ids]).toEqual([nearId]);
    expect([...world.entities.ids]).toEqual([kept]);
    expect(world.lookup.at(far)).not.toContainEqual({
      domain: "entity",
      id: dropped,
    });
  });

  it("drops only the entities outside a square", () => {
    const { world, kept, dropped } = populated();

    expect(world.unloadEntitiesOutside(centre, 2)).toEqual([dropped]);

    expect([...world.entities.ids]).toEqual([kept]);
    expect(world.terrain.optGet(farId)).toBeDefined();
  });
});

describe("World", () => {
  it("exposes an entity, terrain and structure store", () => {
    const world = new World();

    expect(world.entities).toBeInstanceOf(EntityStore);
    expect(world.terrain).toBeInstanceOf(TerrainStore);
    expect(world.structures).toBeInstanceOf(StructureStore);
  });

  describe("simulating", () => {
    const { regionSideLength } = defaultWorldConfig.world;
    const away: Pos = [regionSideLength * 10, 0];

    it("takes in everywhere until limited", () => {
      expect(new World().isSimulated(away)).toBe(true);
    });

    it("is limited to the squares around the centres", () => {
      const world = new World();

      world.simulateAround(
        [
          [0, 0],
          [-away[0], 0],
        ],
        2
      );

      expect(world.isSimulated([0, 0])).toBe(true);
      expect(world.isSimulated([-away[0], 0])).toBe(true);
      expect(world.isSimulated(away)).toBe(false);
    });

    it("queries what has no position, or one which is simulated", () => {
      const world = new World();
      const facing = "up";
      const near = world.entities.spawn({ position: [1, 1], facing });
      world.entities.spawn({ position: away, facing });
      const nowhere = world.entities.spawn({ facing });

      world.simulateAround([[0, 0]], 2);

      expect([...world.querySimulated("facing")]).toEqual([near, nowhere]);
    });
  });

  describe("entitiesIn", () => {
    it("returns the entities of a region which are still there", () => {
      const world = new World();
      const gone = world.entities.spawn({ position: [1, 1] });
      const kept = world.entities.spawn({ position: [2, 2] });
      world.entities.spawn({
        position: [defaultWorldConfig.world.regionSideLength * 10, 0],
      });
      world.indexEntities();

      world.entities.despawn(gone);

      expect(world.entitiesIn(regionPosToId(unsafeRegionPos([0, 0])))).toEqual([
        kept,
      ]);
    });
  });

  describe("entitiesAround", () => {
    it("returns the indexed entities near the position", () => {
      const world = new World();
      const near = world.entities.spawn({ position: [1, 1] });
      world.entities.spawn({
        position: [defaultWorldConfig.world.regionSideLength * 10, 0],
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
    const farAway: Pos = [defaultWorldConfig.world.regionSideLength * 10, 0];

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

    it("returns where each entity was filed beforehand", () => {
      const world = new World();
      const mover = world.entities.spawn({ position: [1, 1] });
      const stayer = world.entities.spawn({ position: [2, 2] });
      const gone = world.entities.spawn({ position: [3, 3] });
      world.indexEntities();
      world.entities.add(mover, "position", farAway);
      world.entities.despawn(gone);
      const spawned = world.entities.spawn({ position: [4, 4] });

      const previous = world.indexEntities([mover, stayer, gone, spawned]);

      const start = regionPosToId(unsafeRegionPos([0, 0]));
      expect(previous).toEqual(
        new Map([
          [mover, start],
          [stayer, start],
          [gone, start],
        ])
      );
    });
  });

  describe("loadWorldAround", () => {
    const half = defaultWorldConfig.world.loadedSideLength / 2;

    it("returns the ids of the square of regions around the position", () => {
      const ids = new World().loadWorldAround([0, 0], flatGenerator);

      expect(ids).toHaveLength(defaultWorldConfig.world.loadedSideLength ** 2);
      expect(ids).toContain(regionPosToId(unsafeRegionPos([-half, -half])));
      expect(ids).toContain(
        regionPosToId(unsafeRegionPos([half - 1, half - 1]))
      );
      expect(ids).not.toContain(regionPosToId(unsafeRegionPos([half, 0])));
      expect(ids).not.toContain(regionPosToId(unsafeRegionPos([0, -half - 1])));
    });

    it("centres the square on the region containing the position", () => {
      const ids = new World().loadWorldAround(
        [
          2.5 * defaultWorldConfig.world.regionSideLength,
          -0.5 * defaultWorldConfig.world.regionSideLength,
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

      const ids = world.loadWorldAround([0, 0], flatGenerator);

      expect(world.terrain.ids.toArray()).toEqual(ids);
      for (const id of ids) {
        expect(world.terrain.get(id)).toEqual(flatTiles(generatedTile));
      }
    });

    it("keeps regions that already exist", () => {
      const world = new World();
      const existing = flatTiles(otherTile);
      world.terrain.add(regionPosToId(unsafeRegionPos([0, 0])), existing);

      world.loadWorldAround([0, 0], flatGenerator);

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

      world.loadWorldAround([0, 0], id => {
        generated.push(id);
        return flatGenerator(id);
      });

      expect(generated).toHaveLength(
        defaultWorldConfig.world.loadedSideLength ** 2 - 1
      );
      expect(generated).not.toContain(regionPosToId(unsafeRegionPos([0, 0])));
    });

    it("returns the same ids when called again", () => {
      const world = new World();

      expect(world.loadWorldAround([0, 0], flatGenerator)).toEqual(
        world.loadWorldAround([0, 0], flatGenerator)
      );
    });

    it("only adds the new regions when the position moves", () => {
      const world = new World();
      world.loadWorldAround([0, 0], flatGenerator);

      world.loadWorldAround(
        [defaultWorldConfig.world.regionSideLength, 0],
        flatGenerator
      );

      expect(world.terrain.ids.toArray()).toHaveLength(
        defaultWorldConfig.world.loadedSideLength *
          (defaultWorldConfig.world.loadedSideLength + 1)
      );
    });
  });

  describe("loadRegions", () => {
    it("generates only the regions it is given", () => {
      const world = new World();
      const id = regionPosToId(unsafeRegionPos([5, 5]));

      world.loadRegions([id], flatGenerator);

      expect(world.terrain.ids.toArray()).toEqual([id]);
    });
  });

  describe("loading regions", () => {
    it("leaves the regions it generates clean", () => {
      const world = new World();
      world.loadWorldAround([0, 0], flatGenerator);

      expect(world.terrain.flushDirtyRegions()).toEqual([]);
      expect(world.structures.flushDirtyStructures()).toEqual(new Map());
    });

    it("leaves the regions of an applied snapshot clean", () => {
      const source = new World();
      const ids = source.loadWorldAround([0, 0], flatGenerator);
      const target = new World();

      target.applySnapshot(source.takeSnapshot(ids));

      expect(target.terrain.flushDirtyRegions()).toEqual([]);
      expect(target.structures.flushDirtyStructures()).toEqual(new Map());
      expect(target.terrain.ids.toArray()).toEqual(ids);
    });
  });

  describe("takeSnapshot", () => {
    it("holds the entities filed under each region which still exist", () => {
      const world = new World();
      const ids = world.loadWorldAround([0, 0], flatGenerator);
      const kept = world.entities.spawn({ position: [1, 1] });
      const gone = world.entities.spawn({ position: [2, 2] });
      world.indexEntities();
      world.entities.despawn(gone);

      const snapshot = world.takeSnapshot(ids);

      const home = regionPosToId(unsafeRegionPos([0, 0]));
      expect([...(snapshot.get(home)?.entities?.keys() ?? [])]).toEqual([kept]);
    });
  });

  describe("takeUpdate", () => {
    const { regionSideLength } = defaultWorldConfig.world;
    const regionAt = (x: number) => regionPosToId(unsafeRegionPos([x, 0]));
    const posIn = (x: number): Pos => [x * regionSideLength + 1, 1];
    const [first, second, third] = [regionAt(0), regionAt(1), regionAt(2)];

    // A world whose entity has moved from one region to another.
    const moved = (from: number, to: number) => {
      const world = new World();
      world.loadWorldAround([0, 0], flatGenerator);
      const id = world.entities.spawn({ position: posIn(from) });
      world.indexEntities();
      world.entities.flushDirtyEntities();
      world.entities.add(id, "position", posIn(to));
      const previous = world.indexEntities();
      const changes = {
        structures: world.structures.flushDirtyStructures(),
        entities: world.entities.flushDirtyEntities(),
        previous,
      };
      return { world, id, changes };
    };

    it("sends what changed of an entity staying in held regions", () => {
      const { world, id, changes } = moved(0, 1);

      const { snapshot, removed } = world.takeUpdate(
        new Set(),
        new Set([first, second]),
        changes
      );

      expect(snapshot).toEqual(
        new Map([
          [
            second,
            {
              entities: new Map([
                [
                  id,
                  {
                    type: "update",
                    set: { position: posIn(1) },
                    unset: new Set(),
                  },
                ],
              ]),
            },
          ],
        ])
      );
      expect(removed).toEqual(new Set());
    });

    it("creates an entity arriving from a region not held", () => {
      const { world, id, changes } = moved(0, 1);

      const { snapshot } = world.takeUpdate(
        new Set(),
        new Set([second]),
        changes
      );

      expect(snapshot.get(second)?.entities?.get(id)).toEqual({
        type: "create",
        components: world.entities.read(id),
      });
    });

    it("removes an entity which leaves the held regions", () => {
      const { world, id, changes } = moved(0, 2);

      const { snapshot, removed } = world.takeUpdate(
        new Set(),
        new Set([first]),
        changes
      );

      expect(snapshot).toEqual(new Map());
      expect(removed).toEqual(new Set([id]));
    });

    it("leaves an entity to the unsent region it moves into", () => {
      const { world, id, changes } = moved(0, 2);

      const { snapshot, removed } = world.takeUpdate(
        new Set([third]),
        new Set([first]),
        changes
      );

      expect(snapshot.get(third)?.entities?.has(id)).toBe(true);
      expect(removed).toEqual(new Set());
    });

    it("removes a despawned entity", () => {
      const { world, id, changes } = moved(0, 0);
      world.entities.despawn(id);
      const previous = world.indexEntities();

      const { removed } = world.takeUpdate(new Set(), new Set([first]), {
        ...changes,
        entities: world.entities.flushDirtyEntities(),
        previous,
      });

      expect(removed).toEqual(new Set([id]));
    });

    it("sends only the structures which changed in held regions", () => {
      const world = new World();
      world.loadWorldAround([0, 0], flatGenerator);
      world.structures.addStructureAt(posIn(0), { type: "tree" });
      world.structures.addStructureAt(posIn(1), { type: "tree" });
      const structures = world.structures.flushDirtyStructures();

      const { snapshot } = world.takeUpdate(new Set(), new Set([first]), {
        structures,
        entities: new Map(),
        previous: new Map(),
      });

      expect(snapshot).toEqual(
        new Map([[first, { structures: structures.get(first) }]])
      );
    });
  });

  describe("applySnapshot", () => {
    const id = regionPosToId(unsafeRegionPos([0, 0]));
    const changed = subTilePosToId(unsafeSubTilePos([1, 1]));
    const removed = subTilePosToId(unsafeSubTilePos([3, 3]));
    const loaded = () => {
      const world = new World();
      world.structures.addStructure(id, changed, { type: "tree" });
      world.structures.addStructure(id, removed, { type: "tree" });
      world.terrain.add(id, flatTiles(otherTile));
      return world;
    };

    it("applies only the structures which changed", () => {
      const world = loaded();

      world.applySnapshot(
        new Map([
          [
            id,
            {
              structures: {
                type: "update",
                set: new Map([[changed, { type: "cactus" }]]),
                unset: new Set([removed]),
              },
            },
          ],
        ])
      );

      expect(world.structures.get(id)).toEqual(
        new Map([[changed, { type: "cactus" }]])
      );
    });

    it("applies the entities of a region", () => {
      const world = loaded();
      const mover = world.entities.spawn({ position: [1, 1] });

      world.applySnapshot(
        new Map([
          [
            id,
            {
              entities: new Map([
                [
                  mover,
                  {
                    type: "update",
                    set: { position: [2, 2] },
                    unset: new Set(),
                  },
                ],
              ]),
            },
          ],
        ])
      );

      expect(world.entities.get(mover, "position")).toEqual([2, 2]);
    });

    it("returns the regions with a change to an entity which isn't here", () => {
      const source = new World();
      const missing = source.entities.spawn({ position: [1, 1] });
      const world = loaded();

      const incomplete = world.applySnapshot(
        new Map([
          [
            id,
            {
              entities: new Map([
                [
                  missing,
                  {
                    type: "update",
                    set: { position: [2, 2] },
                    unset: new Set(),
                  },
                ],
              ]),
            },
          ],
        ])
      );

      expect(incomplete).toEqual([id]);
    });

    it("ignores changes to a region which isn't here", () => {
      const world = new World();

      world.applySnapshot(
        new Map([
          [
            id,
            {
              structures: {
                type: "update",
                set: new Map([[changed, { type: "cactus" }]]),
                unset: new Set(),
              },
            },
          ],
        ])
      );

      expect(world.structures.optGet(id)).toBeUndefined();
    });

    it("keeps the layers which are left out", () => {
      const world = loaded();
      const tiles = world.terrain.get(id);
      const structures = world.structures.get(id);

      world.applySnapshot(new Map([[id, {}]]));

      expect(world.terrain.get(id)).toBe(tiles);
      expect(world.structures.get(id)).toBe(structures);
    });
  });

  describe("unloadRegions", () => {
    it("drops the regions along with the entities in them", () => {
      const world = new World();
      const id = regionPosToId(unsafeRegionPos([0, 0]));
      world.terrain.add(id, flatTiles(otherTile));
      world.structures.addStructureAt([1, 1], { type: "tree" });
      const inside = world.entities.spawn({ position: [1, 1] });
      const outside = world.entities.spawn({ position: [-1, -1] });

      world.unloadRegions(new Set([id]));

      expect(world.terrain.optGet(id)).toBeUndefined();
      expect(world.structures.optGet(id)).toBeUndefined();
      expect(world.entities.optGet(inside, "position")).toBeUndefined();
      expect(world.entities.optGet(outside, "position")).toBeDefined();
    });
  });

  describe("trackChanges", () => {
    const changeEverything = (world: World) => {
      world.entities.spawn({ position: [0, 0] });
      world.loadWorldAround([0, 0], flatGenerator);
      world.terrain.addTile([0, 0], tileToId(otherTile));
      world.structures.addStructureAt([1, 1], { type: "tree" });
    };

    it("tracks changes to every store by default", () => {
      const world = new World();

      changeEverything(world);

      expect(world.entities.flushDirtyEntities().size).toBe(1);
      expect(world.terrain.flushDirtyRegions()).toHaveLength(1);
      expect(world.structures.flushDirtyStructures().size).toBe(1);
    });

    it("tracks nothing in any store when turned off", () => {
      const world = new World({ trackChanges: false });

      changeEverything(world);

      expect(world.entities.flushDirtyEntities()).toEqual(new Map());
      expect(world.terrain.flushDirtyRegions()).toEqual([]);
      expect(world.structures.flushDirtyStructures()).toEqual(new Map());
    });
  });
});
