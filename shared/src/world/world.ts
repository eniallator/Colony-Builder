import { tuple } from "niall-utils/core";
import { mapFilter } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import {
  EntityStore,
  type ComponentName,
  type EntityId,
} from "./entity/index.ts";
import {
  regionIdToPos,
  regionPosToId,
  regionsAround,
  worldToRegionPos,
  type RegionId,
  type RegionPos,
} from "./space/region.ts";
import { TileIndex } from "./space/tile-index.ts";
import { StructureStore } from "./structure/store.ts";
import { TerrainStore } from "./terrain/store.ts";
import type { WorldGenerator, WorldSnapshot } from "./types.ts";

export class World {
  private readonly entityStore: EntityStore;
  private readonly terrainStore: TerrainStore;
  private readonly structureStore: StructureStore;
  private readonly tileIndex = new TileIndex();

  private entityRegions: Map<RegionId, EntityId[]> = new Map();

  /** `trackChanges`: remember what changed, for `flush*Dirty*`. */
  constructor({ trackChanges = true }: { trackChanges?: boolean } = {}) {
    this.entityStore = new EntityStore(this.tileIndex, trackChanges);
    this.terrainStore = new TerrainStore(trackChanges);
    this.structureStore = new StructureStore(this.tileIndex, trackChanges);
  }

  /** Where every structure and entity is. */
  get lookup() {
    return this.tileIndex;
  }

  get entities() {
    return this.entityStore;
  }

  get terrain() {
    return this.terrainStore;
  }

  get structures() {
    return this.structureStore;
  }

  indexEntities() {
    this.entityRegions = Map.groupBy(this.entityStore.query("position"), id =>
      regionPosToId(worldToRegionPos(this.entityStore.get(id, "position")))
    );
  }

  entitiesAround(
    pos: Pos,
    regionSideLength: number,
    componentNames: Exclude<ComponentName, "position">[] = []
  ): EntityId[] {
    const ids = mapFilter(
      regionsAround(worldToRegionPos(pos), regionSideLength),
      id => this.entityRegions.get(id)
    ).flat();

    // Entities may not exist since the index was built, so re-querying
    return this.entityStore.queryWithIds(ids, "position", ...componentNames);
  }

  takeSnapshot(ids: RegionId[]): WorldSnapshot {
    return new Map(
      ids.map(id =>
        tuple(id, {
          tiles: this.terrainStore.get(id),
          structures: this.structureStore.get(id),
        })
      )
    );
  }

  applySnapshot(snapshot: WorldSnapshot): void {
    for (const [id, { tiles, structures }] of snapshot) {
      this.terrainStore.add(id, tiles, false);
      this.structureStore.add(id, structures, false);
    }
  }

  loadWorld(pos: Pos, generator: WorldGenerator): RegionId[] {
    const { loadedSideLength } = getDataConfig().world;
    const ids = regionsAround(worldToRegionPos(pos), loadedSideLength);
    for (const id of ids) {
      if (this.terrainStore.optGet(id) == null) {
        const { tiles, structures } = generator(id);
        this.terrainStore.add(id, tiles, false);
        this.structureStore.add(id, structures, false);
      }
    }
    return ids;
  }

  /** The `ids` whose region lies outside the square of regions centred on `center`. */
  private idsOutside<Id>(
    ids: MapIterator<Id>,
    regionPosOf: (id: Id) => RegionPos,
    center: RegionPos,
    sideLength: number
  ): Id[] {
    const origin = vector.sub(center, sideLength / 2);
    return ids
      .filter(
        id =>
          !vector.inBounds(regionPosOf(id), [sideLength, sideLength], origin)
      )
      .toArray();
  }

  unloadOutside(center: RegionPos, sideLength: number): RegionId[] {
    const unloaded = this.idsOutside(
      this.terrainStore.ids,
      regionIdToPos,
      center,
      sideLength
    );

    for (const id of unloaded) {
      this.terrainStore.delete(id);
      this.structureStore.delete(id);
    }

    return unloaded;
  }

  unloadEntitiesOutside(center: RegionPos, sideLength: number): EntityId[] {
    const unloaded = this.idsOutside(
      this.entityStore.ids,
      id => worldToRegionPos(this.entityStore.get(id, "position")),
      center,
      sideLength
    );

    for (const id of unloaded) {
      this.entityStore.despawn(id);
    }

    return unloaded;
  }

  flushAllDirtyRegions(): RegionId[] {
    return this.terrainStore
      .flushDirtyRegions()
      .concat(this.structureStore.flushDirtyRegions());
  }
}
