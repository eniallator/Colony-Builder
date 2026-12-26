import { tuple, type ReadonlyNonEmptyArray } from "niall-utils/core";
import { mapFilter } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import {
  EntityStore,
  type ComponentName,
  type EntityId,
  type EntityOp,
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
import type {
  RegionSnapshot,
  WorldChanges,
  WorldGenerator,
  WorldSnapshot,
} from "./types.ts";

export class World {
  private readonly entityStore: EntityStore;
  private readonly terrainStore: TerrainStore;
  private readonly structureStore: StructureStore;
  private readonly tileIndex = new TileIndex();

  // The entities in each region.
  private readonly regionToEntities: Map<RegionId, Set<EntityId>> = new Map();
  // The region each entity is filed under in `regionToEntities`.
  private readonly entityToRegion: Map<EntityId, RegionId> = new Map();

  // The regions systems run on: every one, until limited.
  private simulated: ReadonlySet<RegionId> | undefined;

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

  // Limits systems to the squares of regions around each of `centres`.
  simulateAround(centres: Iterable<Pos>, sideLength: number): void {
    this.simulated = new Set(
      Array.from(centres, pos =>
        regionsAround(worldToRegionPos(pos), sideLength)
      ).flat()
    );
  }

  isSimulated(pos: Pos): boolean {
    return this.simulated?.has(regionPosToId(worldToRegionPos(pos))) ?? true;
  }

  // As `entities.query`, leaving out whatever is where systems don't run.
  querySimulated(
    ...names: ReadonlyNonEmptyArray<ComponentName>
  ): Iterable<EntityId> {
    return this.entityStore.query(...names).filter(id => {
      const position = this.entityStore.optGet(id, "position");
      return position == null || this.isSimulated(position);
    });
  }

  // Files each of `ids` under the region it is in, or under none once it has
  // gone. By default these are the entities changed since the last flush.
  // Returns the region each was filed under beforehand, if any.
  indexEntities(
    ids: Iterable<EntityId> = this.entityStore.peekDirtyEntities()
  ): Map<EntityId, RegionId> {
    const previous = new Map<EntityId, RegionId>();
    for (const id of ids) {
      const position = this.entityStore.optGet(id, "position");
      const next =
        position != null
          ? regionPosToId(worldToRegionPos(position))
          : undefined;
      const last = this.entityToRegion.get(id);
      if (last != null) previous.set(id, last);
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
    return previous;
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

  // The entities of a region, as last indexed.
  entitiesIn(id: RegionId): EntityId[] {
    // Entities may not exist since they were filed, so re-querying
    return this.entityStore.queryWithIds(
      [...(this.regionToEntities.get(id) ?? [])],
      "position"
    );
  }

  // Every layer of each region, in full.
  takeSnapshot(ids: RegionId[]): WorldSnapshot {
    return new Map(
      ids.map(id =>
        tuple(id, {
          tiles: this.terrainStore.get(id),
          structures: {
            type: "create",
            structures: this.structureStore.get(id),
          },
          entities: new Map<EntityId, EntityOp>(
            this.entitiesIn(id).map(entityId => [
              entityId,
              { type: "create", components: this.entityStore.read(entityId) },
            ])
          ),
        })
      )
    );
  }

  // The `unsent` regions in full, what has changed in the `held` ones, and the
  // entities which have gone from the latter. Expects the changed entities to
  // have been indexed.
  takeUpdate(
    unsent: ReadonlySet<RegionId>,
    held: ReadonlySet<RegionId>,
    { structures, entities, previous }: WorldChanges
  ): { snapshot: WorldSnapshot; removed: Set<EntityId> } {
    const snapshot = this.takeSnapshot([...unsent]);
    const kept = held.difference(unsent);
    const removed = new Set<EntityId>();
    const layersOf = (id: RegionId): RegionSnapshot => {
      const layers = snapshot.get(id) ?? {};
      snapshot.set(id, layers);
      return layers;
    };

    for (const [id, update] of structures) {
      if (kept.has(id)) layersOf(id).structures = update;
    }

    for (const [id, update] of entities) {
      const next = this.entityToRegion.get(id);
      const last = previous.get(id);
      if (next != null && kept.has(next)) {
        const layers = layersOf(next);
        layers.entities ??= new Map();
        layers.entities.set(
          id,
          last != null && kept.has(last)
            ? update
            : { type: "create", components: this.entityStore.read(id) }
        );
      } else if (
        last != null &&
        held.has(last) &&
        (next == null || !unsent.has(next))
      ) {
        removed.add(id);
      }
    }

    return { snapshot, removed };
  }

  // Changes to a region which isn't here are ignored. Returns the regions with an
  // update to an entity which isn't here.
  applySnapshot(snapshot: WorldSnapshot): RegionId[] {
    const incomplete: RegionId[] = [];

    for (const [id, { tiles, structures, entities }] of snapshot) {
      if (tiles != null) this.terrainStore.add(id, tiles, false);
      if (this.terrainStore.optGet(id) == null) continue;

      const missed = [...(entities?.entries() ?? [])].filter(
        ([entityId, op]) => !this.entityStore.apply(entityId, op)
      );
      if (missed.length > 0) incomplete.push(id);

      if (structures?.type === "create") {
        this.structureStore.add(id, structures.structures);
      } else if (structures != null) {
        for (const subTileId of structures.unset) {
          this.structureStore.deleteStructure(id, subTileId);
        }
        for (const [subTileId, data] of structures.set) {
          this.structureStore.addStructure(id, subTileId, data);
        }
      }
    }

    return incomplete;
  }

  loadWorldAround(pos: Pos, generator: WorldGenerator): RegionId[] {
    const { loadedSideLength } = getWorldConfig().world;
    const ids = regionsAround(worldToRegionPos(pos), loadedSideLength);
    this.loadRegions(ids, generator);
    return ids;
  }

  // Generates whichever of the regions don't exist yet.
  loadRegions(ids: Iterable<RegionId>, generator: WorldGenerator): void {
    for (const id of ids) {
      if (this.terrainStore.optGet(id) == null) {
        const { tiles, structures } = generator(id);
        this.terrainStore.add(id, tiles, false);
        this.structureStore.add(id, structures);
      }
    }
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

  // Drops the regions, along with the entities in them.
  unloadRegions(ids: ReadonlySet<RegionId>): void {
    for (const id of ids) {
      this.terrainStore.delete(id);
      this.structureStore.delete(id);
    }

    const inside = this.entityStore.ids
      .filter(id => {
        const position = this.entityStore.get(id, "position");
        return ids.has(regionPosToId(worldToRegionPos(position)));
      })
      .toArray();
    for (const id of inside) this.entityStore.despawn(id);
  }

  unloadOutside(center: RegionPos, sideLength: number): RegionId[] {
    const unloaded = this.idsOutside(
      this.terrainStore.ids,
      regionIdToPos,
      center,
      sideLength
    );

    this.unloadRegions(new Set(unloaded));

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
}
