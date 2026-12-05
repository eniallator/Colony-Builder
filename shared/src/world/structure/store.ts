import { raise } from "niall-utils/core";
import { mapFind } from "niall-utils/functional";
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
import { structureFootprints } from "./helpers.ts";
import {
  isStructureOfType,
  type RegionStructures,
  type Structure,
  type StructureData,
  type StructureOf,
  type StructureType,
} from "./types.ts";

type LocatedStructure = Structure & { regionId: RegionId; id: SubRegionId };

export class StructureStore {
  private readonly regions: Map<RegionId, RegionStructures> = new Map();
  private readonly dirtyRegions: DirtyTracker<RegionId>;

  constructor(trackChanges: boolean = true) {
    this.dirtyRegions = new DirtyTracker(trackChanges);
  }

  get ids(): MapIterator<RegionId> {
    return this.regions.keys();
  }

  add(id: RegionId, structures: RegionStructures, addToDirty: boolean = true) {
    this.regions.set(id, structures);
    if (addToDirty) this.dirtyRegions.mark(id);
  }

  addStructure(reg: RegionId, sub: SubRegionId, data: StructureData): void {
    const structures =
      this.regions.get(reg) ?? new Map<SubRegionId, StructureData>();
    structures.set(sub, data);
    this.regions.set(reg, structures);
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
    return data != null
      ? { ...data, worldPos: regionIdsToWorldPos(reg, sub) }
      : undefined;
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
          ?.entries()
          .map(([id, data]) => ({
            ...data,
            worldPos: regionIdsToWorldPos(regionId, id),
            regionId,
            id,
          }))
          .toArray() ?? []
    );
  }

  structureAt<T extends StructureType>(
    type: T,
    worldX: number,
    worldY: number
  ): (StructureOf<T> & Omit<LocatedStructure, "type" | "data">) | null {
    const footprintOf = structureFootprints[type];
    if (footprintOf == null) return null;

    const point = Vector.create(worldX, worldY);
    const [regionX, regionY] = worldToRegionPos(worldX, worldY);

    // Structures stick out of their region sideways, so the neighbours count too.
    return mapFind(regionsAround(regionX + 0.5, regionY + 0.5, 3), regionId => {
      for (const [id, structure] of this.regions.get(regionId) ?? []) {
        if (!isStructureOfType(structure, type)) continue;

        const worldPos = regionIdsToWorldPos(regionId, id);
        const { from, size } = footprintOf(structure.data);
        if (point.inBounds(size, Vector.create(...worldPos).add(from))) {
          return { ...structure, worldPos, regionId, id };
        }
      }
      return null;
    });
  }

  delete(id: RegionId): boolean {
    const deleted = this.regions.delete(id);
    if (deleted) this.dirtyRegions.mark(id);
    return deleted;
  }

  deleteStructure(reg: RegionId, sub: SubRegionId): boolean {
    const deleted = this.regions.get(reg)?.delete(sub) ?? false;
    if (deleted) this.dirtyRegions.mark(reg);
    return deleted;
  }

  flushDirtyRegions(): RegionId[] {
    return this.dirtyRegions.flush();
  }
}
