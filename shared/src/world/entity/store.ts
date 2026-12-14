import { raise, type ReadonlyNonEmptyArray } from "niall-utils/core";
import { typedFromEntries, typedToEntries } from "niall-utils/data";

import { DirtyTracker } from "../../lib/dirty.ts";
import type { TileIndex } from "../space/tile-index.ts";
import {
  componentNames,
  unsafeEntityId,
  type ComponentName,
  type Components,
  type EntityId,
  type EntitySnapshot,
  type OptionalComponentName,
  type StoreComponents,
} from "./types.ts";

export class EntityStore {
  private entityCount: number = 0;
  private readonly stores: {
    [C in ComponentName]: Map<EntityId, StoreComponents[C]>;
  } = typedFromEntries(componentNames.map(name => [name, new Map()]));
  private readonly dirtyEntities: DirtyTracker<EntityId>;

  private readonly tileIndex: TileIndex;

  constructor(tileIndex: TileIndex, trackChanges: boolean = true) {
    this.dirtyEntities = new DirtyTracker(trackChanges);
    this.tileIndex = tileIndex;
  }

  get ids(): MapIterator<EntityId> {
    return this.stores[
      "position" satisfies Exclude<ComponentName, OptionalComponentName>
    ].keys();
  }

  add<C extends ComponentName>(
    entity: EntityId,
    name: C,
    component: StoreComponents[C]
  ): void {
    this.set(entity, name, component);
    this.dirtyEntities.mark(entity);
  }

  optGet<C extends ComponentName>(
    id: EntityId,
    name: C
  ): StoreComponents[C] | undefined {
    return this.stores[name].get(id);
  }

  get<C extends ComponentName>(id: EntityId, name: C): StoreComponents[C] {
    return (
      this.optGet(id, name) ??
      raise(new Error(`Entity ${id} has no "${name}" component`))
    );
  }

  delete(id: EntityId, name: ComponentName): boolean {
    const deleted = this.stores[name].delete(id);
    if (deleted) {
      this.index(id);
      this.dirtyEntities.mark(id);
    }
    return deleted;
  }

  queryWithIds<
    Coll extends { filter: (predicate: (id: EntityId) => boolean) => Coll },
  >(ids: Coll, ...names: readonly ComponentName[]): Coll {
    return ids.filter(id => names.every(name => this.stores[name].has(id)));
  }

  query(
    ...[first, ...rest]: ReadonlyNonEmptyArray<ComponentName>
  ): MapIterator<EntityId> {
    return this.queryWithIds(this.stores[first].keys(), ...rest);
  }

  spawn(components: Partial<Components> = {}): EntityId {
    const id = unsafeEntityId(this.entityCount++);
    for (const [name, value] of typedToEntries(components)) {
      if (value !== undefined) this.set(id, name, value);
    }
    this.dirtyEntities.mark(id);
    return id;
  }

  despawn(id: EntityId): void {
    for (const name of componentNames) this.stores[name].delete(id);
    this.index(id);
    this.dirtyEntities.mark(id);
  }

  takeSnapshot(ids: EntityId[]): EntitySnapshot {
    return new Map(
      ids.map(id => [
        id,
        typedFromEntries(
          componentNames.map(name => [name, this.stores[name].get(id)])
        ),
      ])
    );
  }

  applySnapshot(snapshot: EntitySnapshot): void {
    for (const [id, components] of snapshot) {
      for (const name of componentNames) {
        const value = components[name];
        if (value !== undefined) this.set(id, name, value);
        else this.stores[name].delete(id);
      }
      this.index(id);
    }
  }

  peekDirtyEntities(): EntityId[] {
    return this.dirtyEntities.peek();
  }

  flushDirtyEntities(): EntityId[] {
    return this.dirtyEntities.flush();
  }

  // Generic over the name, so a union of names picks no particular map.
  private set<C extends ComponentName>(
    entity: EntityId,
    name: C,
    component: StoreComponents[C]
  ): void {
    this.stores[name].set(entity, component);
    if (name === "position" || name === "bounds") this.index(entity);
  }

  // An entity takes up room once it has both a position and bounds.
  private index(id: EntityId): void {
    const occupant = { domain: "entity", id } as const;
    const position = this.stores.position.get(id);
    const bounds = this.stores.bounds.get(id);
    if (position != null && bounds != null) {
      this.tileIndex.set(occupant, position, bounds);
    } else {
      this.tileIndex.delete(occupant);
    }
  }
}
