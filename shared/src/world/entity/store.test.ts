import { describe, expect, it, vi } from "vitest";

import { TILE_BOUNDS } from "../../geometry/bounds/index.ts";
import { FACINGS } from "../../geometry/facing.ts";
import { TileIndex } from "../index.ts";
import { unsafeEntityId, type Components, type EntityId } from "./index.ts";
import { EntityStore } from "./store.ts";
import { allEntityTypes, componentNames } from "./types.ts";
import { entityComponents } from "#test/entity";

const a = unsafeEntityId(0);
const b = unsafeEntityId(1);
const c = unsafeEntityId(2);

const [typeA, typeB] = allEntityTypes;
// A component which places nothing, and two values for it.
const [facing, turned] = FACINGS;

const component = (overrides: Partial<Components> = {}): Components =>
  entityComponents({
    type: typeA,
    position: [1, 2],
    ...overrides,
  });

describe("peekDirtyEntities", () => {
  it("lists what has changed, and keeps it listed", () => {
    const store = new EntityStore(new TileIndex());
    store.add(a, "facing", facing);

    expect(store.peekDirtyEntities()).toEqual([a]);
    expect(store.peekDirtyEntities()).toEqual([a]);
  });
});

describe("EntityStore", () => {
  describe("add / optGet / get", () => {
    it("stores and returns components per entity", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "facing", facing);
      store.add(b, "facing", turned);

      expect(store.get(a, "facing")).toBe(facing);
      expect(store.optGet(b, "facing")).toBe(turned);
    });

    it("overwrites an existing component", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "facing", facing);
      store.add(a, "facing", turned);

      expect(store.get(a, "facing")).toBe(turned);
    });

    it("returns undefined from optGet when the component is missing", () => {
      expect(
        new EntityStore(new TileIndex()).optGet(a, "facing")
      ).toBeUndefined();
    });

    it("throws from get when the component is missing", () => {
      expect(() => new EntityStore(new TileIndex()).get(a, "facing")).toThrow(
        'Entity 0 has no "facing" component'
      );
    });
  });

  describe("delete", () => {
    it("removes one component and reports whether it existed", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "facing", facing);
      store.add(a, "position", [0, 0]);

      expect(store.delete(a, "facing")).toBe(true);
      expect(store.delete(a, "facing")).toBe(false);
      expect(store.optGet(a, "facing")).toBeUndefined();
      expect(store.optGet(a, "position")).toBeDefined();
    });
  });

  describe("query", () => {
    it("returns entities that have every requested component", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "facing", facing);
      store.add(a, "position", [0, 0]);
      store.add(b, "facing", facing);
      store.add(c, "position", [0, 0]);

      expect([...store.query("facing")]).toEqual([a, b]);
      expect([...store.query("facing", "position")]).toEqual([a]);
    });

    it("returns an empty list when nothing matches", () => {
      expect([...new EntityStore(new TileIndex()).query("facing")]).toEqual([]);
    });
  });

  describe("ids", () => {
    it("iterates the entities that have a position", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "position", [0, 0]);
      store.add(b, "facing", facing);
      store.add(c, "position", [0, 0]);

      expect([...store.ids]).toEqual([a, c]);
    });
  });

  describe("spawn", () => {
    it("hands out sequential ids", () => {
      const store = new EntityStore(new TileIndex());

      expect(store.spawn()).toBe(0);
      expect(store.spawn()).toBe(1);
      expect(store.spawn()).toBe(2);
    });

    it("spawns an entity without components by default", () => {
      const store = new EntityStore(new TileIndex());
      const id = store.spawn();

      expect(componentNames.some(name => store.optGet(id, name) != null)).toBe(
        false
      );
    });

    it("adds the given components", () => {
      const store = new EntityStore(new TileIndex());

      const id = store.spawn({ facing, position: [1, 2] });

      expect(store.get(id, "facing")).toBe(facing);
      expect(store.get(id, "position")).toEqual([1, 2]);
    });

    it("skips components that are undefined", () => {
      const store = new EntityStore(new TileIndex());

      const id = store.spawn({ facing: undefined });

      expect(store.optGet(id, "facing")).toBeUndefined();
    });

    it("does not reuse the id of a despawned entity", () => {
      const store = new EntityStore(new TileIndex());
      const gone = store.spawn();
      store.despawn(gone);

      expect(store.spawn()).not.toBe(gone);
    });
  });

  describe("despawn", () => {
    it("removes every component of the entity only", () => {
      const store = new EntityStore(new TileIndex());
      const gone = store.spawn({ facing, position: [0, 0] });
      const kept = store.spawn({ facing, position: [0, 0] });

      store.despawn(gone);

      expect(store.optGet(gone, "facing")).toBeUndefined();
      expect(store.optGet(gone, "position")).toBeUndefined();
      expect([...store.query("facing")]).toEqual([kept]);
    });
  });

  describe("read / apply", () => {
    const held = () => {
      const store = new EntityStore(new TileIndex());
      const id = store.spawn({ type: typeA, position: [1, 2] });
      return { store, id };
    };

    it("reads every component an entity holds", () => {
      const { store, id } = held();

      expect(store.read(id)).toEqual({ type: typeA, position: [1, 2] });
    });

    it("replaces every component of an entity with a create", () => {
      const { store, id } = held();

      store.apply(id, { type: "create", components: component({ facing }) });

      expect(store.read(id)).toEqual(component({ facing }));
    });

    it("writes and removes only what changed", () => {
      const { store, id } = held();
      store.add(id, "facing", facing);

      store.apply(id, {
        type: "update",
        set: { position: [3, 4] },
        unset: new Set(["facing"]),
      });

      expect(store.read(id)).toEqual({ type: typeA, position: [3, 4] });
      expect(store.optGet(id, "facing")).toBeUndefined();
    });

    it("ignores an update to an entity which isn't here", () => {
      const store = new EntityStore(new TileIndex());

      const applied = store.apply(a, {
        type: "update",
        set: { facing },
        unset: new Set(),
      });

      expect(applied).toBe(false);
      expect(store.optGet(a, "facing")).toBeUndefined();
    });

    it("creates an entity from a create", () => {
      const store = new EntityStore(new TileIndex());

      const applied = store.apply(a, {
        type: "create",
        components: component(),
      });

      expect(applied).toBe(true);
      expect(store.read(a)).toEqual(component());
    });

    it("does not mark what it applies as dirty", () => {
      const store = new EntityStore(new TileIndex());

      store.apply(a, { type: "create", components: component() });

      expect(store.flushDirtyEntities()).toEqual(new Map());
    });
  });

  describe("dirty entities", () => {
    const spawned: Partial<Components> = { type: typeA, position: [1, 2] };
    const stored = () => {
      const store = new EntityStore(new TileIndex());
      const id = store.spawn(spawned);
      store.flushDirtyEntities();
      return { store, id };
    };
    const changes = (
      id: EntityId,
      set: Partial<Components> = {},
      unset: (keyof Components)[] = []
    ) => new Map([[id, { type: "update", set, unset: new Set(unset) }]]);

    it("lists every component of a spawned entity", () => {
      const store = new EntityStore(new TileIndex());

      const id = store.spawn(spawned);

      expect(store.flushDirtyEntities()).toEqual(changes(id, spawned));
    });

    it("lists only the component which was added", () => {
      const { store, id } = stored();

      store.add(id, "facing", facing);

      expect(store.flushDirtyEntities()).toEqual(changes(id, { facing }));
    });

    it("lists the latest value of a component changed more than once", () => {
      const { store, id } = stored();

      store.add(id, "facing", facing);
      store.add(id, "facing", turned);

      expect(store.flushDirtyEntities()).toEqual(
        changes(id, { facing: turned })
      );
    });

    it("lists a deleted component as unset", () => {
      const { store, id } = stored();
      store.add(id, "facing", facing);
      store.flushDirtyEntities();

      store.delete(id, "facing");

      expect(store.flushDirtyEntities()).toEqual(changes(id, {}, ["facing"]));
    });

    it("lists a component deleted then added again as only set", () => {
      const { store, id } = stored();

      store.delete(id, "type");
      store.add(id, "type", typeB);

      expect(store.flushDirtyEntities()).toEqual(changes(id, { type: typeB }));
    });

    it("leaves out an entity when the component to delete was not there", () => {
      const { store, id } = stored();

      store.delete(id, "facing");

      expect(store.flushDirtyEntities()).toEqual(new Map());
    });

    it("lists every component of a despawned entity as unset", () => {
      const { store, id } = stored();

      store.despawn(id);

      expect(store.flushDirtyEntities()).toEqual(
        changes(id, {}, ["type", "position"])
      );
    });

    it("leaves out an entity that was only read", () => {
      const { store, id } = stored();

      store.get(id, "position");
      store.query("position");
      store.read(id);

      expect(store.flushDirtyEntities()).toEqual(new Map());
    });

    describe("when not tracking changes", () => {
      it("never lists an entity", () => {
        const store = new EntityStore(new TileIndex(), false);

        const id = store.spawn(component());
        store.add(id, "facing", facing);
        store.delete(id, "facing");
        store.despawn(id);

        expect(store.flushDirtyEntities()).toEqual(new Map());
      });
    });
  });

  describe("indexing in the tile index", () => {
    const placed = (overrides: Partial<Components> = {}) =>
      component({ bounds: TILE_BOUNDS, ...overrides });
    const tracked = () => {
      const tileIndex = new TileIndex();
      const indexed = vi.spyOn(tileIndex, "set");
      return { store: new EntityStore(tileIndex), indexed };
    };

    it("indexes a spawned entity once, however many components place it", () => {
      const { store, indexed } = tracked();

      store.spawn(placed());

      expect(indexed).toHaveBeenCalledOnce();
    });

    it("indexes an applied entity once", () => {
      const { store, indexed } = tracked();

      store.apply(a, { type: "create", components: placed() });

      expect(indexed).toHaveBeenCalledOnce();
    });

    it("indexes an entity again when its position changes", () => {
      const { store, indexed } = tracked();
      const id = store.spawn(placed());
      indexed.mockClear();

      store.add(id, "position", [5, 6]);

      expect(indexed).toHaveBeenCalledOnce();
    });

    it("does not index an entity again when another component changes", () => {
      const { store, indexed } = tracked();
      const id = store.spawn(placed());
      indexed.mockClear();

      store.add(id, "facing", facing);

      expect(indexed).not.toHaveBeenCalled();
    });
  });

  describe("reserveIds", () => {
    it("spawns from the reserved id on", () => {
      const store = new EntityStore(new TileIndex());

      store.reserveIds(c);

      expect(store.nextId).toBe(c);
      expect(store.spawn()).toBe(c);
    });

    it("never goes back to an id already spawned", () => {
      const store = new EntityStore(new TileIndex());
      store.spawn();
      store.spawn();

      store.reserveIds(a);

      expect(store.nextId).toBe(c);
    });
  });
});
