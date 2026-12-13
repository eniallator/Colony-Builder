import type { Vector } from "vectyped/classes";
import { vector } from "vectyped/functional";

import {
  boundsOverlap,
  posToCornerPos,
  tilesCovered,
  type Bounds,
} from "../../geometry/bounds/index.ts";
import type { EntityId } from "../entity/id.ts";
import type { StructureRef } from "../structure/types.ts";
import { regionPosToId, worldToRegionPos, type RegionId } from "./region.ts";
import type { SubTileId } from "./sub-tile.ts";
import { tilePosToKey, unsafeTilePos, type TileKey } from "./tile.ts";

/** Anything which takes up room in the world. */
export type Occupant =
  ({ domain: "structure" } & StructureRef) | { domain: "entity"; id: EntityId };

interface Entry {
  occupant: Occupant;
  position: Vector<2>;
  bounds: Bounds;
  tiles: TileKey[];
  /** The regions it reaches into, other than the one its position is in. */
  reaches: RegionId[];
}

/** Where everything is: which tiles and regions each thing reaches into. */
export class TileIndex {
  private readonly tiles = new Map<TileKey, Set<Entry>>();
  private readonly reached = new Map<RegionId, Set<Entry>>();
  // Structures are grouped by their region, and entities together.
  private readonly entries = new Map<
    RegionId | null,
    Map<SubTileId | EntityId, Entry>
  >();

  set(occupant: Occupant, position: Vector<2>, bounds: Bounds): void {
    this.delete(occupant);

    const home = regionPosToId(worldToRegionPos(position.toArray()));
    const covered = tilesCovered(position, bounds);
    const reaches = new Set(
      covered.map(tile => regionPosToId(worldToRegionPos(tile)))
    );
    reaches.delete(home);
    const entry: Entry = {
      occupant,
      position: position.copy(),
      bounds,
      tiles: covered.map(tile => tilePosToKey(unsafeTilePos(tile))),
      reaches: [...reaches],
    };

    const [group, key] = this.slotOf(occupant);
    const grouped =
      this.entries.get(group) ?? new Map<SubTileId | EntityId, Entry>();
    this.entries.set(group, grouped.set(key, entry));
    for (const tile of entry.tiles) {
      const sharing = this.tiles.get(tile) ?? new Set<Entry>();
      this.tiles.set(tile, sharing.add(entry));
    }
    for (const region of entry.reaches) {
      const sharing = this.reached.get(region) ?? new Set<Entry>();
      this.reached.set(region, sharing.add(entry));
    }
  }

  delete(occupant: Occupant): void {
    const [group, key] = this.slotOf(occupant);
    const entry = this.entries.get(group)?.get(key);
    if (entry == null) return;

    this.entries.get(group)?.delete(key);
    for (const tile of entry.tiles) {
      const sharing = this.tiles.get(tile);
      sharing?.delete(entry);
      if (sharing?.size === 0) this.tiles.delete(tile);
    }
    for (const region of entry.reaches) {
      const sharing = this.reached.get(region);
      sharing?.delete(entry);
      if (sharing?.size === 0) this.reached.delete(region);
    }
  }

  /** Forgets the structures stored in a region. */
  deleteRegion(regionId: RegionId): void {
    for (const { occupant } of this.entries.get(regionId)?.values() ?? []) {
      this.delete(occupant);
    }
    this.entries.delete(regionId);
  }

  /** Whatever covers the point. */
  at(x: number, y: number): Occupant[] {
    const sharing = this.tiles.get(
      tilePosToKey(unsafeTilePos(vector.floor([x, y])))
    );
    return (
      sharing
        ?.values()
        .filter(({ position, bounds }) => {
          const [left, top] = posToCornerPos(position, bounds).toArray();
          return (
            x >= left &&
            x < left + bounds.width &&
            y >= top &&
            y < top + bounds.height
          );
        })
        .map(({ occupant }) => occupant)
        .toArray() ?? []
    );
  }

  /** Whatever shares any area with `bounds` at `position`. */
  overlapping(position: Vector<2>, bounds: Bounds): Occupant[] {
    const near = new Set(
      tilesCovered(position, bounds).flatMap(tile => [
        ...(this.tiles.get(tilePosToKey(unsafeTilePos(tile))) ?? []),
      ])
    );
    return [...near]
      .filter(entry =>
        boundsOverlap(entry.position, entry.bounds, position, bounds)
      )
      .map(({ occupant }) => occupant);
  }

  /** Whatever reaches into the region from outside it. */
  reaching(regionId: RegionId): Occupant[] {
    return (
      this.reached
        .get(regionId)
        ?.values()
        .map(({ occupant }) => occupant)
        .toArray() ?? []
    );
  }

  private slotOf(occupant: Occupant): [RegionId, SubTileId] | [null, EntityId] {
    return occupant.domain === "structure"
      ? [occupant.regionId, occupant.subTileId]
      : [null, occupant.id];
  }
}
