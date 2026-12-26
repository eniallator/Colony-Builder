import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../../config/index.ts";
import type { Pos } from "../../geometry/pos.ts";
import { DirtyKeyTracker } from "../../lib/dirty.ts";
import type { StructureRef } from "../game-ref.ts";
import {
  regionIdsToWorldPos,
  regionIdToPos,
  regionsAround,
  worldPosToRegionIds,
  worldToRegionPos,
  type RegionId,
} from "../space/region.ts";
import type { SubTileId } from "../space/sub-tile.ts";
import type { TileIndex } from "../space/tile-index.ts";
import { structureBoundsOf } from "./helpers.ts";
import {
  encConduitType,
  type RegionStructures,
  type Structure,
  type StructureData,
  type StructureOf,
  type StructuresUpdate,
  type StructureType,
} from "./types.ts";

type LocatedStructure = Structure & StructureRef;

type LocatedStructureOf<T extends StructureType> = StructureOf<T> &
  Omit<LocatedStructure, "type" | "data">;

export class StructureStore {
  private readonly regions: Map<RegionId, RegionStructures> = new Map();
  private readonly dirtyStructures: DirtyKeyTracker<RegionId, SubTileId>;
  private readonly tileIndex: TileIndex;

  constructor(tileIndex: TileIndex, trackChanges: boolean = true) {
    this.dirtyStructures = new DirtyKeyTracker(trackChanges);
    this.tileIndex = tileIndex;
  }

  get ids(): MapIterator<RegionId> {
    return this.regions.keys();
  }

  private index(regionId: RegionId, subTileId: SubTileId, data: StructureData) {
    const { worldPos, bounds } = this.placement(regionId, subTileId, data);
    this.tileIndex.set(
      { domain: "structure", regionId, subTileId },
      worldPos,
      bounds
    );
  }

  add(id: RegionId, structures: RegionStructures) {
    this.regions.set(id, structures);
    this.tileIndex.deleteRegion(id);
    for (const [subTileId, data] of structures) this.index(id, subTileId, data);
  }

  addStructure(reg: RegionId, sub: SubTileId, data: StructureData): void {
    const structures =
      this.regions.get(reg) ?? new Map<SubTileId, StructureData>();
    structures.set(sub, data);
    this.regions.set(reg, structures);
    this.index(reg, sub, data);
    this.dirtyStructures.mark(reg, sub);
  }

  addStructureAt(pos: Pos, data: StructureData): void {
    this.addStructure(...worldPosToRegionIds(pos), data);
  }

  optGet(id: RegionId): RegionStructures | undefined {
    return this.regions.get(id);
  }

  get(id: RegionId): RegionStructures {
    return (
      this.optGet(id) ??
      raise(new Error(`No region exists at ${regionIdToPos(id).join(",")}`))
    );
  }

  optGetStructure(reg: RegionId, sub: SubTileId): Structure | undefined {
    const data = this.regions.get(reg)?.get(sub);
    return data != null
      ? { ...data, ...this.placement(reg, sub, data) }
      : undefined;
  }

  // Where `data` stands in the world, and how much room it takes.
  private placement(
    reg: RegionId,
    sub: SubTileId,
    data: StructureData
  ): Pick<Structure, "worldPos" | "bounds"> {
    const bounds = structureBoundsOf(data.type, data.data);
    const stored = regionIdsToWorldPos(reg, sub);
    const { subTileSideLength } = getWorldConfig().world;
    // A stored position is floored to a sub-tile step, and a conduit's centre
    // may be half a step past that.
    const worldPos = encConduitType.guard(data.type)
      ? pipe(
          bounds,
          vector.multiply(subTileSideLength),
          vector.mod(2),
          vector.divide(2 * subTileSideLength),
          vector.add(stored)
        )
      : stored;
    return { worldPos, bounds };
  }

  private locate(ref: StructureRef, data: StructureData): LocatedStructure {
    return {
      ...data,
      ...this.placement(ref.regionId, ref.subTileId, data),
      ...ref,
    };
  }

  private located(ref: StructureRef): LocatedStructure | undefined {
    const data = this.regions.get(ref.regionId)?.get(ref.subTileId);
    return data != null ? this.locate(ref, data) : undefined;
  }

  structuresAround(pos: Pos, sideLength: number): LocatedStructure[] {
    const { regionSideLength } = getWorldConfig().world;
    // The half region centres the window on that region, rather than on its
    // corner, so it reaches as far right and down as it does left and up.
    return regionsAround(
      pipe(worldToRegionPos(pos), vector.add(0.5)),
      Math.ceil(sideLength / regionSideLength)
    ).flatMap(regionId =>
      Array.from(this.regions.get(regionId) ?? [], ([subTileId, data]) =>
        this.locate({ domain: "structure", regionId, subTileId }, data)
      )
    );
  }

  // A structure covering the point, of `type` if given.
  structureAt<T extends StructureType = StructureType>(
    pos: Pos,
    type?: T
  ): LocatedStructureOf<T> | null {
    for (const occupant of this.tileIndex.at(pos)) {
      if (occupant.domain !== "structure") continue;

      const found = this.located(occupant);
      if (found != null && (type == null || found.type === type)) {
        return found as LocatedStructureOf<T>;
      }
    }
    return null;
  }

  delete(id: RegionId): boolean {
    const deleted = this.regions.delete(id);
    if (deleted) this.tileIndex.deleteRegion(id);
    return deleted;
  }

  deleteStructure(reg: RegionId, sub: SubTileId): boolean {
    const deleted = this.regions.get(reg)?.delete(sub) ?? false;
    if (deleted) {
      this.tileIndex.delete({
        domain: "structure",
        regionId: reg,
        subTileId: sub,
      });
      this.dirtyStructures.mark(reg, sub);
    }
    return deleted;
  }

  // What each changed region now holds, and no longer holds, of what changed.
  flushDirtyStructures(): Map<RegionId, StructuresUpdate> {
    return new Map(
      Array.from(this.dirtyStructures.flush(), ([id, subTileIds]) => {
        const set = new Map<SubTileId, StructureData>();
        const unset = new Set<SubTileId>();
        for (const subTileId of subTileIds) {
          const data = this.regions.get(id)?.get(subTileId);
          if (data != null) set.set(subTileId, data);
          else unset.add(subTileId);
        }
        return [id, { type: "update", set, unset }];
      })
    );
  }
}
