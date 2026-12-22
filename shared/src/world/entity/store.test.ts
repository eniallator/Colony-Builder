import { raise } from "niall-utils/core";
import { describe, expect, it, vi } from "vitest";

import { TILE_BOUNDS } from "../../geometry/bounds/index.ts";
import { itemTypes, type Inventory } from "../../item/types.ts";
import { TileIndex } from "../index.ts";
import { unsafeEntityId, type Components, type EntityId } from "./index.ts";
import { EntityStore } from "./store.ts";
import {
  allEntityTypes,
  componentNames,
  encEntitySnapshot,
  type EntitySnapshot,
} from "./types.ts";
import { entityComponents } from "#test/entity";

const a = unsafeEntityId(0);
const b = unsafeEntityId(1);
const c = unsafeEntityId(2);

const [typeA, typeB] = allEntityTypes;
const [itemType] = itemTypes;
const speed = 1;

const component = (overrides: Partial<Components> = {}): Components =>
  entityComponents({
    type: typeA,
    position: [1, 2],
    ...overrides,
  });

const snapshotOf = (...entities: [EntityId, Components][]): EntitySnapshot =>
  new Map(entities);

describe("EntityStore", () => {
  describe("add / optGet / get", () => {
    it("stores and returns components per entity", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "speed", 1);
      store.add(b, "speed", 2);

      expect(store.get(a, "speed")).toBe(1);
      expect(store.optGet(b, "speed")).toBe(2);
    });

    it("overwrites an existing component", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "speed", 1);
      store.add(a, "speed", 5);

      expect(store.get(a, "speed")).toBe(5);
    });

    it("returns undefined from optGet when the component is missing", () => {
      expect(
        new EntityStore(new TileIndex()).optGet(a, "speed")
      ).toBeUndefined();
    });

    it("throws from get when the component is missing", () => {
      expect(() => new EntityStore(new TileIndex()).get(a, "speed")).toThrow(
        'Entity 0 has no "speed" component'
      );
    });
  });

  describe("delete", () => {
    it("removes one component and reports whether it existed", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "speed", 1);
      store.add(a, "position", [0, 0]);

      expect(store.delete(a, "speed")).toBe(true);
      expect(store.delete(a, "speed")).toBe(false);
      expect(store.optGet(a, "speed")).toBeUndefined();
      expect(store.optGet(a, "position")).toBeDefined();
    });
  });

  describe("query", () => {
    it("returns entities that have every requested component", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "speed", 1);
      store.add(a, "position", [0, 0]);
      store.add(b, "speed", 1);
      store.add(c, "position", [0, 0]);

      expect([...store.query("speed")]).toEqual([a, b]);
      expect([...store.query("speed", "position")]).toEqual([a]);
    });

    it("returns an empty list when nothing matches", () => {
      expect([...new EntityStore(new TileIndex()).query("speed")]).toEqual([]);
    });
  });

  describe("ids", () => {
    it("iterates the entities that have a position", () => {
      const store = new EntityStore(new TileIndex());
      store.add(a, "position", [0, 0]);
      store.add(b, "speed", 1);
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

      const id = store.spawn({ speed: 3, position: [1, 2] });

      expect(store.get(id, "speed")).toBe(3);
      expect(store.get(id, "position")).toEqual([1, 2]);
    });

    it("skips components that are undefined", () => {
      const store = new EntityStore(new TileIndex());

      const id = store.spawn({ speed: undefined });

      expect(store.optGet(id, "speed")).toBeUndefined();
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
      const gone = store.spawn({ speed: 1, position: [0, 0] });
      const kept = store.spawn({ speed: 1, position: [0, 0] });

      store.despawn(gone);

      expect(store.optGet(gone, "speed")).toBeUndefined();
      expect(store.optGet(gone, "position")).toBeUndefined();
      expect([...store.query("speed")]).toEqual([kept]);
    });
  });

  describe("takeSnapshot", () => {
    const first = component();
    const second = component({ type: typeB, speed });
    const storeOfBoth = () => {
      const store = new EntityStore(new TileIndex());
      return { store, ids: [store.spawn(first), store.spawn(second)] };
    };

    it("captures the components of entities by id", () => {
      const { store } = storeOfBoth();

      expect(store.takeSnapshot([a, b])).toEqual(
        snapshotOf([a, first], [b, second])
      );
    });

    it("only captures the requested ids", () => {
      const { store } = storeOfBoth();

      expect([...store.takeSnapshot([b]).keys()]).toEqual([b]);
    });

    it("is empty when no ids are requested", () => {
      expect(storeOfBoth().store.takeSnapshot([])).toEqual(new Map());
    });

    it("can be applied to another EntityStore", () => {
      const { store, ids } = storeOfBoth();
      const other = new EntityStore(new TileIndex());

      other.applySnapshot(store.takeSnapshot(ids));

      expect(other.takeSnapshot(ids)).toEqual(store.takeSnapshot(ids));
    });
  });

  describe("dirty entities", () => {
    const stored = () => {
      const store = new EntityStore(new TileIndex());
      const id = store.spawn(component());
      store.flushDirtyEntities();
      return { store, id };
    };

    it("includes a spawned entity", () => {
      const store = new EntityStore(new TileIndex());

      const id = store.spawn(component());

      expect(store.flushDirtyEntities()).toEqual([id]);
    });

    it("includes an entity a component was added to", () => {
      const { store, id } = stored();

      store.add(id, "speed", speed);

      expect(store.flushDirtyEntities()).toEqual([id]);
    });

    it("includes an entity a component was replaced on", () => {
      const { store, id } = stored();
      store.add(id, "speed", speed);
      store.flushDirtyEntities();

      store.add(id, "speed", speed + 1);

      expect(store.flushDirtyEntities()).toEqual([id]);
    });

    it("includes an entity a component was deleted from", () => {
      const { store, id } = stored();
      store.add(id, "speed", speed);
      store.flushDirtyEntities();

      store.delete(id, "speed");

      expect(store.flushDirtyEntities()).toEqual([id]);
    });

    it("leaves out an entity when the component to delete was not there", () => {
      const { store, id } = stored();

      store.delete(id, "speed");

      expect(store.flushDirtyEntities()).toEqual([]);
    });

    it("includes a despawned entity", () => {
      const { store, id } = stored();

      store.despawn(id);

      expect(store.flushDirtyEntities()).toEqual([id]);
    });

    it("leaves out an entity that was only read", () => {
      const { store, id } = stored();

      store.get(id, "position");
      store.query("position");
      store.takeSnapshot([id]);

      expect(store.flushDirtyEntities()).toEqual([]);
    });

    describe("when not tracking changes", () => {
      it("never lists an entity", () => {
        const store = new EntityStore(new TileIndex(), false);

        const id = store.spawn(component());
        store.add(id, "speed", speed);
        store.delete(id, "speed");
        store.despawn(id);

        expect(store.flushDirtyEntities()).toEqual([]);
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

    it("indexes each entity of an applied snapshot once", () => {
      const { store, indexed } = tracked();

      store.applySnapshot(
        snapshotOf([a, placed()], [b, placed({ position: [3, 4] })])
      );

      expect(indexed).toHaveBeenCalledTimes(2);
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

      store.add(id, "speed", speed);

      expect(indexed).not.toHaveBeenCalled();
    });
  });

  describe("applySnapshot", () => {
    it("creates the described entities", () => {
      const store = new EntityStore(new TileIndex());

      store.applySnapshot(
        snapshotOf(
          [
            a,
            component({
              destination: [7, 8],
              speed,
            }),
          ],
          [
            b,
            component({
              type: typeB,
              position: [3, 4],
              conveyable: true,
            }),
          ]
        )
      );

      expect(store.get(a, "type")).toBe(typeA);
      expect(store.get(a, "position")).toEqual([1, 2]);
      expect(store.get(a, "destination")).toEqual([7, 8]);
      expect(store.get(a, "speed")).toBe(speed);
      expect(store.optGet(a, "conveyable")).toBeUndefined();
      expect(store.get(b, "type")).toBe(typeB);
      expect(store.get(b, "position")).toEqual([3, 4]);
      expect(store.get(b, "conveyable")).toBe(true);
      expect(store.optGet(b, "speed")).toBeUndefined();
    });

    it("updates existing entities in place", () => {
      const store = new EntityStore(new TileIndex());
      store.applySnapshot(snapshotOf([a, component()]));

      store.applySnapshot(snapshotOf([a, component({ position: [9, 9] })]));

      expect(store.get(a, "position")).toEqual([9, 9]);
    });

    // A snapshot only holds the entities that changed, so it never removes any.
    it("keeps every component of an entity missing from the snapshot", () => {
      const store = new EntityStore(new TileIndex());
      store.applySnapshot(
        snapshotOf(
          [a, component()],
          [
            b,
            component({
              destination: [7, 8],
              speed,
              conveyable: true,
            }),
          ]
        )
      );

      store.applySnapshot(snapshotOf([a, component()]));

      expect([...store.query("position")]).toEqual([a, b]);
      expect(store.get(b, "type")).toBe(typeA);
      expect(store.get(b, "destination")).toEqual([7, 8]);
      expect(store.get(b, "speed")).toBe(speed);
      expect(store.get(b, "conveyable")).toBe(true);
    });

    it("does not mark the entities it applies as dirty", () => {
      const store = new EntityStore(new TileIndex());

      store.applySnapshot(snapshotOf([a, component()]));

      expect(store.flushDirtyEntities()).toEqual([]);
    });

    describe("components missing from the snapshot", () => {
      const populated = () => {
        const store = new EntityStore(new TileIndex());
        store.applySnapshot(
          snapshotOf(
            [
              a,
              component({
                destination: [7, 8],
                speed,
              }),
            ],
            [b, component({ type: typeB, conveyable: true })]
          )
        );
        return store;
      };

      it("clears a destination the snapshot no longer has", () => {
        const store = populated();

        store.applySnapshot(snapshotOf([a, component({ speed })]));

        expect([...store.query("destination")]).toEqual([]);
        expect(store.get(a, "speed")).toBe(speed);
      });

      it("clears a speed the snapshot no longer has", () => {
        const store = populated();

        store.applySnapshot(
          snapshotOf([a, component({ destination: [7, 8] })])
        );

        expect([...store.query("speed")]).toEqual([]);
        expect(store.get(a, "destination")).toEqual([7, 8]);
      });

      it("clears a conveyable the snapshot no longer has", () => {
        const store = populated();

        store.applySnapshot(snapshotOf([b, component({ type: typeB })]));

        expect([...store.query("conveyable")]).toEqual([]);
      });

      it("stores and then clears an inventory", () => {
        const store = populated();
        const inventory: Inventory = { items: { [itemType]: { count: 2 } } };

        store.applySnapshot(
          snapshotOf([b, component({ type: typeB, inventory })])
        );
        expect(store.get(b, "inventory")).toEqual(inventory);

        store.applySnapshot(snapshotOf([b, component({ type: typeB })]));
        expect([...store.query("inventory")]).toEqual([]);
      });

      it("clears components omitted from a decoded snapshot", () => {
        const store = populated();
        const decoded = encEntitySnapshot.decode(
          encEntitySnapshot.encode(snapshotOf([a, component()]))
        );

        store.applySnapshot(decoded ?? raise(new Error("Did not decode")));

        expect([...store.query("destination")]).toEqual([]);
        expect([...store.query("speed")]).toEqual([]);
      });
    });
  });
});
