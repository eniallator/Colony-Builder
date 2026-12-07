import type { Vector } from "vectyped";

import { tilesCovered, type Bounds } from "../../bounds/index.ts";
import {
  tilePosToKey,
  type RegionId,
  type SubRegionId,
  type TileKey,
} from "../region.ts";
import type { StructureRef } from "./types.ts";

type Entry = StructureRef & { tiles: TileKey[] };

/** Which structures reach into each tile. */
export class TileIndex {
  private readonly tiles = new Map<TileKey, Set<Entry>>();
  private readonly regions = new Map<RegionId, Map<SubRegionId, Entry>>();

  set(ref: StructureRef, position: Vector<2>, bounds: Bounds): void {
    this.delete(ref);
    const { regionId, subRegionId } = ref;
    const tiles = tilesCovered(position, bounds).map(([x, y]) =>
      tilePosToKey(x, y)
    );
    const entry = { regionId, subRegionId, tiles };

    const region = this.regions.get(regionId) ?? new Map<SubRegionId, Entry>();
    this.regions.set(regionId, region.set(subRegionId, entry));
    for (const tile of tiles) {
      const entries = this.tiles.get(tile) ?? new Set<Entry>();
      this.tiles.set(tile, entries.add(entry));
    }
  }

  delete({ regionId, subRegionId }: StructureRef): void {
    const entry = this.regions.get(regionId)?.get(subRegionId);
    if (entry == null) return;

    this.regions.get(regionId)?.delete(subRegionId);
    for (const tile of entry.tiles) {
      const entries = this.tiles.get(tile);
      entries?.delete(entry);
      if (entries?.size === 0) this.tiles.delete(tile);
    }
  }

  deleteRegion(regionId: RegionId): void {
    for (const subRegionId of this.regions.get(regionId)?.keys().toArray() ??
      []) {
      this.delete({ regionId, subRegionId });
    }
    this.regions.delete(regionId);
  }

  /** The structures reaching into the tile which the point is in. */
  at(x: number, y: number): Iterable<StructureRef> {
    return this.tiles.get(tilePosToKey(Math.floor(x), Math.floor(y))) ?? [];
  }
}
