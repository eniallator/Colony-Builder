import { raise } from "niall-utils/core";
import { mapFilter, pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../../config/index.ts";
import type { Pos } from "../../geometry/pos.ts";
import { DirtyTracker } from "../../lib/dirty.ts";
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
import type {
  RegionStructures,
  Structure,
  StructureData,
  StructureOf,
  StructureRef,
  StructureType,
} from "./types.ts";

type LocatedStructure = Structure & StructureRef;

type LocatedStructureOf<T extends StructureType> = StructureOf<T> &
  Omit<LocatedStructure, "type" | "data">;

export class StructureStore {
  private readonly regions: Map<RegionId, RegionStructures> = new Map();
  private readonly dirtyRegions: DirtyTracker<RegionId>;
  private readonly tileIndex: TileIndex;

  constructor(tileIndex: TileIndex, trackChanges: boolean = true) {
    this.dirtyRegions = new DirtyTracker(trackChanges);
    this.tileIndex = tileIndex;
  }

  get ids(): MapIterator<RegionId> {
    return this.regions.keys();
  }

  private index(regionId: RegionId, subTileId: SubTileId, data: StructureData) {
    const { worldPos, bounds } = this.describe(regionId, subTileId, data);
    this.tileIndex.set(
      { domain: "structure", regionId, subTileId },
      worldPos,
      bounds
    );
  }

  add(id: RegionId, structures: RegionStructures, addToDirty: boolean = true) {
    this.regions.set(id, structures);
    this.tileIndex.deleteRegion(id);
    for (const [subTileId, data] of structures) {
      this.index(id, subTileId, data);
    }
    if (addToDirty) this.dirtyRegions.mark(id);
  }

  addStructure(reg: RegionId, sub: SubTileId, data: StructureData): void {
    const structures =
      this.regions.get(reg) ?? new Map<SubTileId, StructureData>();
    structures.set(sub, data);
    this.regions.set(reg, structures);
    this.index(reg, sub, data);
    this.dirtyRegions.mark(reg);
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
    return data != null ? this.describe(reg, sub, data) : undefined;
  }

  /** Where `data` stands in the world, and how much room it takes. */
  private describe(
    reg: RegionId,
    sub: SubTileId,
    data: StructureData
  ): Structure {
    const bounds = structureBoundsOf(data.type, data.data);
    const stored = regionIdsToWorldPos(reg, sub);
    const { subTileSideLength } = getDataConfig().world;
    // A stored position is floored to a sub-tile step, and a belt's centre may
    // be half a step past that.
    const worldPos =
      data.type === "conveyor"
        ? vector.add(
            stored,
            pipe(
              [bounds.width, bounds.height],
              vector.multiply(subTileSideLength),
              vector.mod(2),
              vector.divide(2 * subTileSideLength)
            )
          )
        : stored;
    return { ...data, worldPos, bounds };
  }

  private located(ref: StructureRef): LocatedStructure | undefined {
    const { regionId, subTileId } = ref;
    const structure = this.optGetStructure(regionId, subTileId);
    return structure != null
      ? { ...structure, regionId, subTileId }
      : undefined;
  }

  structuresAround(pos: Pos, sideLength: number): LocatedStructure[] {
    const { regionSideLength } = getDataConfig().world;
    // The half region centres the window on that region, rather than on its
    // corner, so it reaches as far right and down as it does left and up.
    return regionsAround(
      pipe(worldToRegionPos(pos), vector.add(0.5)),
      Math.ceil(sideLength / regionSideLength)
    ).flatMap(regionId =>
      mapFilter(this.regions.get(regionId)?.keys().toArray() ?? [], subTileId =>
        this.located({ regionId, subTileId })
      )
    );
  }

  /** A structure covering the point, of `type` if given. */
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
    if (deleted) {
      this.tileIndex.deleteRegion(id);
      this.dirtyRegions.mark(id);
    }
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
      this.dirtyRegions.mark(reg);
    }
    return deleted;
  }

  flushDirtyRegions(): RegionId[] {
    return this.dirtyRegions.flush();
  }
}
