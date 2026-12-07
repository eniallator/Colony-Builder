import { raise } from "niall-utils/core";
import { Vector } from "vectyped";

import { getDataConfig } from "../../config/index.ts";
import { DirtyTracker } from "../dirty.ts";
import {
  regionIdsToWorldPos,
  regionIdToPos,
  regionsAround,
  worldPosToRegionIds,
  worldToRegionPos,
  type RegionId,
  type SubRegionId,
} from "../region.ts";
import type { TileIndex } from "../tile-index.ts";
import { structureBoundsOf } from "./helpers.ts";
import {
  isStructureOfType,
  type RegionStructures,
  type Structure,
  type StructureData,
  type StructureOf,
  type StructureRef,
  type StructureType,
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

  private index(ref: StructureRef) {
    for (const { worldPos, bounds } of this.located(ref)) {
      this.tileIndex.set(
        { domain: "structure", ...ref },
        Vector.create(...worldPos),
        bounds
      );
    }
  }

  add(id: RegionId, structures: RegionStructures, addToDirty: boolean = true) {
    this.regions.set(id, structures);
    this.tileIndex.deleteRegion(id);
    for (const subRegionId of structures.keys()) {
      this.index({ regionId: id, subRegionId });
    }
    if (addToDirty) this.dirtyRegions.mark(id);
  }

  addStructure(reg: RegionId, sub: SubRegionId, data: StructureData): void {
    const structures =
      this.regions.get(reg) ?? new Map<SubRegionId, StructureData>();
    structures.set(sub, data);
    this.regions.set(reg, structures);
    this.index({ regionId: reg, subRegionId: sub });
    this.dirtyRegions.mark(reg);
  }

  addStructureAt(worldX: number, worldY: number, data: StructureData): void {
    this.addStructure(...worldPosToRegionIds(worldX, worldY), data);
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

  optGetStructure(reg: RegionId, sub: SubRegionId): Structure | undefined {
    const data = this.regions.get(reg)?.get(sub);
    if (data == null) return undefined;

    const bounds = structureBoundsOf(data.type, data.data);
    const worldPos = Vector.create(...regionIdsToWorldPos(reg, sub));
    // A stored position is floored to a sub-region step, and a belt's centre may
    // be half a step past that.
    if (data.type === "conveyor") {
      const { subRegionSideLength } = getDataConfig().world;
      worldPos.add(
        Vector.create(bounds.width, bounds.height)
          .multiply(subRegionSideLength)
          .map(steps => steps % 2)
          .divide(2 * subRegionSideLength)
      );
    }
    return { ...data, worldPos: worldPos.toArray(), bounds };
  }

  private located({ regionId, subRegionId }: StructureRef): LocatedStructure[] {
    const structure = this.optGetStructure(regionId, subRegionId);
    return structure != null ? [{ ...structure, regionId, subRegionId }] : [];
  }

  structuresAround(
    worldX: number,
    worldY: number,
    sideLength: number
  ): LocatedStructure[] {
    const { regionSideLength } = getDataConfig().world;
    const [regionX, regionY] = worldToRegionPos(worldX, worldY);
    // The half region centres the window on that region, rather than on its
    // corner, so it reaches as far right and down as it does left and up.
    return regionsAround(
      regionX + 0.5,
      regionY + 0.5,
      Math.ceil(sideLength / regionSideLength)
    ).flatMap(
      regionId =>
        this.regions
          .get(regionId)
          ?.keys()
          .toArray()
          .flatMap(subRegionId => this.located({ regionId, subRegionId })) ?? []
    );
  }

  /** A structure covering the point, of `type` if given. */
  structureAt<T extends StructureType = StructureType>(
    worldX: number,
    worldY: number,
    type?: T
  ): LocatedStructureOf<T> | null {
    for (const occupant of this.tileIndex.at(worldX, worldY)) {
      if (occupant.domain !== "structure") continue;

      const found = this.located(occupant).find(
        structure => type == null || isStructureOfType(structure, type)
      );
      if (found != null) return found as LocatedStructureOf<T>;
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

  deleteStructure(reg: RegionId, sub: SubRegionId): boolean {
    const deleted = this.regions.get(reg)?.delete(sub) ?? false;
    if (deleted) {
      this.tileIndex.delete({
        domain: "structure",
        regionId: reg,
        subRegionId: sub,
      });
      this.dirtyRegions.mark(reg);
    }
    return deleted;
  }

  flushDirtyRegions(): RegionId[] {
    return this.dirtyRegions.flush();
  }
}
