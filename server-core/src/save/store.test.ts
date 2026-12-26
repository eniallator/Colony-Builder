import {
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  unsafeEntityId,
  unsafeRegionPos,
  uuidV7,
  World,
  type PlayerId,
  type RegionId,
} from "@colony-builder/shared";
import {
  entityComponents,
  flatGenerator,
} from "@colony-builder/shared/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { bundlePath, bundleSideLength, regionBundleId } from "./bundle.ts";
import { encIds, IDS_PATH, type Ids } from "./ids.ts";
import { memoryStorage, type SaveStorage } from "./storage.ts";
import { createSaveStore } from "./store.ts";

beforeAll(() => {
  setWorldConfig(defaultWorldConfig);
});

const home = regionPosToId(unsafeRegionPos([0, 0]));
// In a bundle apart from `home`.
const far = regionPosToId(unsafeRegionPos([bundleSideLength, 0]));
const homePath = bundlePath(regionBundleId(home));
const farPath = bundlePath(regionBundleId(far));

const noIds = (): Ids => ({
  nextEntityId: unsafeEntityId(0),
  players: new Map(),
});

const setup = (storage: SaveStorage = memoryStorage(), ids: Ids = noIds()) => {
  const world = new World();
  const write = vi.spyOn(storage, "write");
  const store = createSaveStore(world, storage, ids);
  const written = () => [...(write.mock.lastCall?.[0].keys() ?? [])];
  return { world, store, storage, write, written };
};

const nothing = { regions: [], previous: [], entities: [] };
const unused = () => new Set<RegionId>();

describe("createSaveStore", () => {
  it("spawns entities from the saved id on", () => {
    const { world } = setup(memoryStorage(), {
      nextEntityId: unsafeEntityId(9),
      players: new Map(),
    });

    expect(world.entities.spawn()).toBe(9);
  });

  describe("loading", () => {
    it("is ready for a region once its bundle has been read", async () => {
      const { store } = setup();

      expect(store.isReady(home)).toBe(false);
      await store.load([home]);

      expect(store.isReady(home)).toBe(true);
    });

    it("reads each bundle once", async () => {
      const storage = memoryStorage();
      const read = vi.spyOn(storage, "read");
      const { store } = setup(storage);

      store.isReady(home);
      await store.load([home, home]);

      expect(read).toHaveBeenCalledExactlyOnceWith(homePath);
    });

    it("holds aside the players saved in a bundle", async () => {
      const storage = memoryStorage();
      const player = unsafeEntityId(3);
      const first = setup(storage);
      await first.store.load([home]);
      first.world.loadRegions([home], flatGenerator);
      first.store.offline.set(player, entityComponents({ position: [0, 0] }));
      first.store.mark({ ...nothing, regions: [home] });
      await first.store.save(() => new Set([home]));

      const { world, store } = setup(storage, {
        nextEntityId: unsafeEntityId(4),
        players: new Map([[uuidV7() as PlayerId, { id: player, pos: [0, 0] }]]),
      });
      await store.load([home]);

      expect([...store.offline.keys()]).toEqual([player]);
      expect(world.entities.optGet(player, "position")).toBeUndefined();
    });

    it("never takes a corrupt bundle as ready", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const storage = memoryStorage();
      await storage.write(new Map([[homePath, Uint8Array.of(9)]]));
      const { store } = setup(storage);

      await expect(store.load([home])).rejects.toThrow(homePath);

      expect(store.isReady(home)).toBe(false);
      expect(log).toHaveBeenCalledOnce();
      log.mockRestore();
    });
  });

  describe("saving", () => {
    it("writes only the bundles which changed, then the ids", async () => {
      const { store, written } = setup();
      await store.load([home, far]);

      store.mark({ ...nothing, regions: [home] });
      await store.save(unused);

      expect(written()).toEqual([homePath, IDS_PATH]);
    });

    it("writes a changed bundle once", async () => {
      const { store, written } = setup();
      await store.load([home]);
      store.mark({ ...nothing, previous: [home] });

      await store.save(() => new Set([home]));
      await store.save(() => new Set([home]));

      expect(written()).toEqual([IDS_PATH]);
    });

    it("ignores changes to a region which isn't loaded", async () => {
      const { store, written } = setup();

      store.mark({ ...nothing, regions: [home], previous: [far] });
      await store.save(unused);

      expect(written()).toEqual([IDS_PATH]);
    });

    it("loads the bundle an entity moves into, and saves it once there", async () => {
      const reading = Promise.withResolvers<undefined>();
      const storage = memoryStorage();
      vi.spyOn(storage, "read").mockReturnValueOnce(reading.promise);
      const { world, store, written } = setup(storage);
      const entity = world.entities.spawn({ position: [0, 0] });

      store.mark({ ...nothing, entities: [entity, unsafeEntityId(5)] });
      await store.save(unused);
      expect(written()).toEqual([IDS_PATH]);

      reading.resolve(undefined);
      await store.load([home]);
      await store.save(unused);
      expect(written()).toEqual([homePath, IDS_PATH]);
    });

    it("records where each player is, loaded or not", async () => {
      const [here, held, gone] = [1, 2, 3].map(unsafeEntityId);
      const ids = [uuidV7(), uuidV7(), uuidV7()] as PlayerId[];
      const players: Ids["players"] = new Map(
        [here, held, gone].map((id, idx) => [
          ids[idx] ?? (uuidV7() as PlayerId),
          { id: id ?? unsafeEntityId(0), pos: [0, 0] },
        ])
      );
      const { world, store, storage } = setup(memoryStorage(), {
        nextEntityId: unsafeEntityId(4),
        players,
      });
      world.entities.add(here ?? unsafeEntityId(1), "position", [1, 1]);
      store.offline.set(
        held ?? unsafeEntityId(2),
        entityComponents({ position: [2, 2] })
      );

      await store.save(unused);

      const bytes = await storage.read(IDS_PATH);
      const saved = bytes != null ? encIds.decode(bytes) : undefined;
      expect([...(saved?.players.values() ?? [])].map(p => p.pos)).toEqual([
        [1, 1],
        [2, 2],
        [0, 0],
      ]);
    });

    it("writes a bundle again after its write fails", async () => {
      const { store, write, written } = setup();
      await store.load([home]);
      store.mark({ ...nothing, regions: [home] });
      write.mockRejectedValueOnce(new Error("Disk full"));

      await expect(store.save(unused)).rejects.toThrow("Disk full");
      expect(store.isReady(home)).toBe(true);
      await store.save(unused);

      expect(written()).toEqual([homePath, IDS_PATH]);
    });

    it("waits for a save under way", async () => {
      const writing = Promise.withResolvers<undefined>();
      const { store, write } = setup();
      write.mockReturnValueOnce(writing.promise);

      const first = store.save(unused);
      const second = store.save(unused);
      await Promise.resolve();
      expect(write).toHaveBeenCalledOnce();

      writing.resolve(undefined);
      await Promise.all([first, second]);
      expect(write).toHaveBeenCalledTimes(2);
    });
  });

  describe("unloading", () => {
    it("drops the bundles with no region in use, and what is in them", async () => {
      const { world, store } = setup();
      await store.load([home, far]);
      world.loadRegions([home, far], flatGenerator);
      const inHome = unsafeEntityId(1);
      const inFar = unsafeEntityId(2);
      store.offline.set(inHome, entityComponents({ position: [0, 0] }));
      store.offline.set(
        inFar,
        entityComponents({
          position: [
            bundleSideLength * defaultWorldConfig.world.regionSideLength,
            0,
          ],
        })
      );

      await store.save(() => new Set([home]));

      expect(world.terrain.optGet(home)).toBeDefined();
      expect(world.terrain.optGet(far)).toBeUndefined();
      expect([...store.offline.keys()]).toEqual([inHome]);
      expect(store.isReady(home)).toBe(true);
      expect(store.isReady(far)).toBe(false);
    });

    it("brings back what was saved when a bundle is loaded again", async () => {
      const { world, store } = setup();
      await store.load([far]);
      world.loadRegions([far], flatGenerator);
      const tiles = world.terrain.get(far);
      store.mark({ ...nothing, regions: [far] });
      await store.save(unused);

      await store.load([far]);

      expect(world.terrain.get(far)).toEqual(tiles);
      await expect(setup().storage.read(farPath)).resolves.toBeUndefined();
    });

    it("keeps a bundle which changed while being written", async () => {
      const writing = Promise.withResolvers<undefined>();
      const { world, store, write } = setup();
      await store.load([home]);
      world.loadRegions([home], flatGenerator);
      write.mockReturnValueOnce(writing.promise);

      const saving = store.save(unused);
      await Promise.resolve();
      store.mark({ ...nothing, regions: [home] });
      writing.resolve(undefined);
      await saving;

      expect(world.terrain.optGet(home)).toBeDefined();
    });
  });
});
