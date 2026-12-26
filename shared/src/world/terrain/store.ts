import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../../config/index.ts";
import { posToIdx, type Pos } from "../../geometry/pos.ts";
import { DirtyTracker } from "../../lib/dirty.ts";
import {
  regionIdToPos,
  regionPosToId,
  worldToRegionPos,
  type RegionId,
} from "../space/region.ts";
import { idToTile, type RegionTiles, type Tile, type TileId } from "./types.ts";

const flatRegionIdx = (pos: Pos): number => {
  const { regionSideLength } = getWorldConfig().world;
  return pipe(
    pos,
    vector.floor,
    vector.positiveMod(regionSideLength),
    posToIdx(regionSideLength)
  );
};

export class TerrainStore {
  private readonly regions: Map<RegionId, RegionTiles> = new Map();
  private readonly dirtyRegions: DirtyTracker<RegionId>;

  constructor(trackChanges: boolean = true) {
    this.dirtyRegions = new DirtyTracker(trackChanges);
  }

  get ids(): MapIterator<RegionId> {
    return this.regions.keys();
  }

  add(id: RegionId, region: RegionTiles, addToDirty: boolean = true) {
    this.regions.set(id, region);
    if (addToDirty) this.dirtyRegions.mark(id);
  }

  addTile(pos: Pos, tile: TileId): void {
    const id = regionPosToId(worldToRegionPos(pos));
    const tiles =
      this.regions.get(id) ??
      raise(new Error(`No region exists for world pos ${pos.join(",")}`));
    const idx = flatRegionIdx(pos);
    if (tiles[idx] !== tile) {
      tiles[idx] = tile;
      this.dirtyRegions.mark(id);
    }
  }

  optGet(id: RegionId): RegionTiles | undefined {
    return this.regions.get(id);
  }

  get(id: RegionId): RegionTiles {
    return (
      this.optGet(id) ??
      raise(new Error(`No region exists at ${regionIdToPos(id).join(",")}`))
    );
  }

  delete(id: RegionId): boolean {
    const deleted = this.regions.delete(id);
    if (deleted) this.dirtyRegions.mark(id);
    return deleted;
  }

  optTileAt(pos: Pos): Tile | undefined {
    const id = this.regions.get(regionPosToId(worldToRegionPos(pos)))?.[
      flatRegionIdx(pos)
    ];
    return id != null ? idToTile(id) : undefined;
  }

  tileAt(pos: Pos): Tile {
    return (
      this.optTileAt(pos) ??
      raise(new Error(`No region exists for position ${pos.join(", ")}`))
    );
  }

  flushDirtyRegions(): RegionId[] {
    return this.dirtyRegions.flush();
  }
}
