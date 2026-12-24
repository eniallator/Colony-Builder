import { raise, type ReadonlyNonEmptyArray } from "niall-utils/core";
import { typedFromEntries, typedToEntries } from "niall-utils/data";

import { DirtyKeyTracker } from "../../lib/dirty.ts";
import type { TileIndex } from "../space/tile-index.ts";
import {
  componentNames,
  unsafeEntityId,
  type ComponentName,
  type Components,
  type EntityId,
  type EntityOp,
  type EntityUpdate,
  type RequiredComponentName,
  type StoreComponents,
} from "./types.ts";

export class EntityStore {
  private entityCount: number = 0;
  private readonly stores: {
    [C in ComponentName]: Map<EntityId, StoreComponents[C]>;
  } = typedFromEntries(componentNames.map(name => [name, new Map()]));
  private readonly dirtyEntities: DirtyKeyTracker<EntityId, ComponentName>;

  private readonly tileIndex: TileIndex;

  constructor(tileIndex: TileIndex, trackChanges: boolean = true) {
    this.dirtyEntities = new DirtyKeyTracker(trackChanges);
    this.tileIndex = tileIndex;
  }

  get ids(): MapIterator<EntityId> {
    return this.stores["position" satisfies RequiredComponentName].keys();
  }

  // The id the next entity spawned takes.
  get nextId(): EntityId {
    return unsafeEntityId(this.entityCount);
  }

  // Keeps every id below `next` from being spawned.
  reserveIds(next: EntityId): void {
    this.entityCount = Math.max(this.entityCount, next);
  }

  add<C extends ComponentName>(
    entity: EntityId,
    name: C,
    component: StoreComponents[C]
  ): void {
    this.stores[name].set(entity, component);
    if (name === "position" || name === "bounds") this.index(entity);
    this.dirtyEntities.mark(entity, name);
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
      this.dirtyEntities.mark(id, name);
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
      // A union of names picks no particular map, so any is written to.
      const store: Map<EntityId, unknown> = this.stores[name];
      if (value !== undefined) {
        store.set(id, value);
        this.dirtyEntities.mark(id, name);
      }
    }
    this.index(id);
    return id;
  }

  despawn(id: EntityId): void {
    for (const name of componentNames) {
      if (this.stores[name].delete(id)) this.dirtyEntities.mark(id, name);
    }
    this.index(id);
  }

  // Every component the entity holds.
  read(id: EntityId): Components {
    return typedFromEntries(
      componentNames.map(name => [name, this.stores[name].get(id)])
    );
  }

  // Returns whether it applied: an update to an entity which isn't here doesn't.
  apply(id: EntityId, op: EntityOp): boolean {
    if (op.type === "update" && this.optGet(id, "position") == null) {
      return false;
    }

    const written = op.type === "create" ? op.components : op.set;
    const names =
      op.type === "create"
        ? componentNames
        : [...typedToEntries(op.set).map(([name]) => name), ...op.unset];
    for (const name of names) {
      // A union of names picks no particular map, so any is written to.
      const store: Map<EntityId, unknown> = this.stores[name];
      const value = written[name];
      if (value !== undefined) store.set(id, value);
      else store.delete(id);
    }
    this.index(id);
    return true;
  }

  peekDirtyEntities(): EntityId[] {
    return this.dirtyEntities.peek();
  }

  // What each changed entity now holds, and no longer holds, of what changed.
  flushDirtyEntities(): Map<EntityId, EntityUpdate> {
    return new Map(
      Array.from(this.dirtyEntities.flush(), ([id, names]) => {
        const held = [...names].filter(name => this.stores[name].has(id));
        const set: Partial<Components> = typedFromEntries(
          held.map(name => [name, this.stores[name].get(id)])
        );
        return [
          id,
          { type: "update", set, unset: names.difference(new Set(held)) },
        ];
      })
    );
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
