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

  // The entities in each region.
  private readonly regionToEntities: Map<RegionId, Set<EntityId>> = new Map();
  // The region each entity is filed under in `regionToEntities`.
  private readonly entityToRegion: Map<EntityId, RegionId> = new Map();

  // `trackChanges`: remember what changed, for `flush*Dirty*`.
  constructor({ trackChanges = true }: { trackChanges?: boolean } = {}) {
    this.entityStore = new EntityStore(this.tileIndex, trackChanges);
    this.terrainStore = new TerrainStore(trackChanges);
    this.structureStore = new StructureStore(this.tileIndex, trackChanges);
  }

  // Where every structure and entity is.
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

  // Files each of `ids` under the region it is in, or under none once it has
  // gone. By default these are the entities changed since the last flush.
  indexEntities(
    ids: Iterable<EntityId> = this.entityStore.peekDirtyEntities()
  ): void {
    for (const id of ids) {
      const position = this.entityStore.optGet(id, "position");
      const next =
        position != null
          ? regionPosToId(worldToRegionPos(position))
          : undefined;
      const last = this.entityToRegion.get(id);
      if (next === last) continue;

      if (last != null) {
        const remaining = this.regionToEntities.get(last);
        remaining?.delete(id);
        if (remaining?.size === 0) this.regionToEntities.delete(last);
      }
      if (next != null) {
        const sharing = this.regionToEntities.get(next) ?? new Set<EntityId>();
        this.regionToEntities.set(next, sharing.add(id));
        this.entityToRegion.set(id, next);
      } else {
        this.entityToRegion.delete(id);
      }
    }
  }

  entitiesAround(
    pos: Pos,
    regionSideLength: number,
    componentNames: Exclude<ComponentName, "position">[] = []
  ): EntityId[] {
    const ids = mapFilter(
      regionsAround(worldToRegionPos(pos), regionSideLength),
      id => this.regionToEntities.get(id)
    ).flatMap(sharing => [...sharing]);

    // Entities may not exist since they were filed, so re-querying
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

  // The `ids` whose region lies outside the square of regions centred on `center`.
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
