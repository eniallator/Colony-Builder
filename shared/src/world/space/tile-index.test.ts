import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { TILE_BOUNDS } from "../../geometry/bounds/index.ts";
import { unsafeEntityId } from "../entity/id.ts";
import { World } from "../world.ts";
import { regionPosToId, unsafeRegionPos } from "./region.ts";
import { subTilePosToId, unsafeSubTilePos } from "./sub-tile.ts";
import { TileIndex, type Occupant } from "./tile-index.ts";
import { entityComponents } from "#test/entity";

const { regionSideLength } = defaultDataConfig.world;
const origin = regionPosToId(unsafeRegionPos([0, 0]));
const beside = regionPosToId(unsafeRegionPos([1, 0]));

const entity: Occupant = { domain: "entity", id: unsafeEntityId(1) };
const structure: Occupant = {
  domain: "structure",
  regionId: origin,
  subTileId: subTilePosToId(unsafeSubTilePos([0, 0])),
};

const here = Vector.create(2.5, 3.5);
// Part in the first region and part in the one to its right.
const astride = Vector.create(regionSideLength - 0.25, 3.5);

const indexWith = (occupant: Occupant, position: Vector<2> = here) => {
  const index = new TileIndex();
  index.set(occupant, position, TILE_BOUNDS);
  return index;
};

describe("TileIndex", () => {
  describe("at", () => {
    it("lists what covers a point", () => {
      expect(indexWith(entity).at(2, 3)).toEqual([entity]);
    });

    it("leaves out what shares the tile but not the point", () => {
      const index = indexWith(entity, Vector.create(2.75, 3.5));

      expect(index.at(2, 3.5)).toEqual([]);
    });

    it("lists nothing where there is nothing", () => {
      expect(new TileIndex().at(2, 3)).toEqual([]);
    });
  });

  describe("overlapping", () => {
    it("lists what shares area, once however many tiles they share", () => {
      const index = indexWith(entity, Vector.create(3, 3.5));

      expect(index.overlapping(Vector.create(3, 3.5), TILE_BOUNDS)).toEqual([
        entity,
      ]);
    });

    it("leaves out what only touches", () => {
      const index = indexWith(entity);

      expect(index.overlapping(here.copy().add([1, 0]), TILE_BOUNDS)).toEqual(
        []
      );
    });
  });

  describe("reaching", () => {
    it("lists what reaches into a region from outside it", () => {
      const index = indexWith(entity, astride);

      expect(index.reaching(beside)).toEqual([entity]);
      expect(index.reaching(origin)).toEqual([]);
    });
  });

  describe("set", () => {
    it("moves what is already there", () => {
      const index = indexWith(entity, astride);

      index.set(entity, here, TILE_BOUNDS);

      expect(index.at(...astride.toArray())).toEqual([]);
      expect(index.reaching(beside)).toEqual([]);
      expect(index.at(...here.toArray())).toEqual([entity]);
    });
  });

  describe("delete", () => {
    it("forgets one thing, leaving what shares its tile", () => {
      const index = indexWith(entity, astride);
      index.set(structure, astride, TILE_BOUNDS);

      index.delete(entity);

      expect(index.at(...astride.toArray())).toEqual([structure]);
      expect(index.reaching(beside)).toEqual([structure]);
    });

    it("does nothing for what isn't there", () => {
      const index = indexWith(entity);

      index.delete(structure);

      expect(index.at(...here.toArray())).toEqual([entity]);
    });
  });

  describe("deleteRegion", () => {
    it("forgets the region's structures, and no entity", () => {
      const index = indexWith(entity);
      index.set(structure, here, TILE_BOUNDS);

      index.deleteRegion(origin);

      expect(index.at(...here.toArray())).toEqual([entity]);
    });
  });
});

describe("World lookup", () => {
  it("follows an entity as it is spawned, moved and despawned", () => {
    const world = new World();
    const id = world.entities.spawn(entityComponents({ position: here }));
    const there = here.copy().add(5);
    const found = [{ domain: "entity", id }];

    expect(world.lookup.at(...here.toArray())).toEqual(found);

    world.entities.add(id, "position", there);
    expect(world.lookup.at(...here.toArray())).toEqual([]);
    expect(world.lookup.at(...there.toArray())).toEqual(found);

    world.entities.despawn(id);
    expect(world.lookup.at(...there.toArray())).toEqual([]);
  });

  it("forgets an entity which loses its bounds", () => {
    const world = new World();
    const id = world.entities.spawn(entityComponents({ position: here }));

    world.entities.delete(id, "bounds");

    expect(world.lookup.at(...here.toArray())).toEqual([]);
  });
});
