import {
  DirtyTracker,
  type EntityId,
  type RegionId,
  type World,
} from "@colony-builder/shared";
import { raise, tuple } from "niall-utils/core";

import {
  bundlePath,
  bundleRegionIds,
  encBundleSave,
  regionBundleId,
  type BundleId,
} from "./bundle.ts";
import {
  applyBundle,
  regionOfPos,
  takeBundle,
  type Offline,
} from "./contents.ts";
import { encIds, IDS_PATH, type Ids } from "./ids.ts";
import type { SaveFiles, SaveStorage } from "./storage.ts";

export interface TickChanges {
  // Regions whose terrain or structures changed.
  regions: Iterable<RegionId>;
  // Regions which changed entities were in beforehand.
  previous: Iterable<RegionId>;
  entities: Iterable<EntityId>;
}

export interface SaveStore {
  players: Ids["players"];
  offline: Offline;
  // Whether a region can be used, asking for its bundle if not.
  isReady: (region: RegionId) => boolean;
  load: (regions: Iterable<RegionId>) => Promise<void>;
  mark: (changes: TickChanges) => void;
  // Writes what has changed, after any save already under way, then unloads the
  // bundles which hold none of the regions in use.
  save: (inUse: () => ReadonlySet<RegionId>) => Promise<void>;
}

// Keeps the bundles of a world in step with a save.
export const createSaveStore = (
  world: World,
  storage: SaveStorage,
  { nextEntityId, players }: Ids
): SaveStore => {
  const offline: Offline = new Map();
  // Every bundle which has been asked for, and those which have arrived.
  const loads = new Map<BundleId, Promise<void>>();
  const loaded = new Set<BundleId>();
  const dirty = new DirtyTracker<BundleId>(true);
  let queue = Promise.resolve();

  world.entities.reserveIds(nextEntityId);

  const loadBundle = async (bundleId: BundleId): Promise<void> => {
    const path = bundlePath(bundleId);
    const bytes = await storage.read(path);
    if (bytes != null) {
      const bundle =
        encBundleSave.decode(bytes) ??
        raise(new Error(`Could not decode ${path}`));
      const playerIds = new Set(Array.from(players.values(), ({ id }) => id));
      applyBundle(world, offline, playerIds, bundleId, bundle);
    }
    loaded.add(bundleId);
  };

  // A bundle which fails to load is never taken as loaded, so is not saved over.
  const request = (id: BundleId): Promise<void> => {
    const pending = loads.get(id);
    if (pending != null) return pending;

    const load = loadBundle(id);
    loads.set(id, load);
    load.catch((error: unknown) => {
      console.error(error);
    });
    return load;
  };

  const unload = (inUse: ReadonlySet<RegionId>): void => {
    const kept = new Set([
      ...Array.from(inUse, regionBundleId),
      ...dirty.peek(),
    ]);
    const unused = loaded.difference(kept);
    const regions = new Set([...unused].flatMap(bundleRegionIds));

    world.unloadRegions(regions);
    for (const [id, { position }] of offline) {
      if (regions.has(regionOfPos(position))) offline.delete(id);
    }
    for (const id of unused) {
      loaded.delete(id);
      loads.delete(id);
    }
  };

  const write = async (inUse: () => ReadonlySet<RegionId>): Promise<void> => {
    const changed = dirty.flush();
    const ready = changed.filter(id => loaded.has(id));
    // The rest wait until they have loaded.
    for (const id of changed) if (!loaded.has(id)) dirty.mark(id);

    for (const player of players.values()) {
      player.pos =
        world.entities.optGet(player.id, "position") ??
        offline.get(player.id)?.position ??
        player.pos;
    }

    const files: SaveFiles = new Map([
      ...ready.map(id =>
        tuple(
          bundlePath(id),
          encBundleSave.encode(takeBundle(world, offline, id))
        )
      ),
      tuple(
        IDS_PATH,
        encIds.encode({ nextEntityId: world.entities.nextId, players })
      ),
    ]);

    try {
      await storage.write(files);
    } catch (error: unknown) {
      for (const id of ready) dirty.mark(id);
      throw error;
    }
    unload(inUse());
  };

  return {
    players,
    offline,

    isReady: region => {
      const id = regionBundleId(region);
      if (loaded.has(id)) return true;

      void request(id);
      return false;
    },

    load: async regions => {
      await Promise.all(
        Array.from(new Set(Array.from(regions, regionBundleId)), request)
      );
    },

    mark: ({ regions, previous, entities }) => {
      for (const region of [...regions, ...previous]) {
        const id = regionBundleId(region);
        if (loaded.has(id)) dirty.mark(id);
      }
      // An entity which has moved into an unloaded bundle brings it back.
      for (const entity of entities) {
        const position = world.entities.optGet(entity, "position");
        if (position == null) continue;

        const id = regionBundleId(regionOfPos(position));
        void request(id);
        dirty.mark(id);
      }
    },

    save: inUse => {
      const run = () => write(inUse);
      // A save which failed doesn't stop the next.
      queue = queue.then(run, run);
      return queue;
    },
  };
};
