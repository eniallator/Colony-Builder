import {
  regionPosToId,
  worldToRegionPos,
  type Components,
  type EntityId,
  type Pos,
  type RegionId,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

import { bundleRegionIds, type BundleId, type BundleSave } from "./bundle.ts";

// The entities which are saved, but are not in the world.
export type Offline = Map<EntityId, Components>;

export const regionOfPos = (pos: Pos): RegionId =>
  regionPosToId(worldToRegionPos(pos));

// What is to be saved of a bundle.
export const takeBundle = (
  world: World,
  offline: Offline,
  id: BundleId
): BundleSave => {
  const offlineIn = Map.groupBy(offline, ([_, { position }]) =>
    regionOfPos(position)
  );

  return bundleRegionIds(id).map(region => {
    const tiles = world.terrain.optGet(region);
    return tiles == null
      ? undefined
      : {
          tiles,
          structures: world.structures.get(region),
          entities: new Map([
            ...world
              .entitiesIn(region)
              .map(entity => tuple(entity, world.entities.read(entity))),
            ...(offlineIn.get(region) ?? []),
          ]),
        };
  });
};

// Adds a saved bundle, holding the entities of `players` aside as offline.
export const applyBundle = (
  world: World,
  offline: Offline,
  players: ReadonlySet<EntityId>,
  id: BundleId,
  bundle: BundleSave
): void => {
  for (const [idx, region] of bundleRegionIds(id).entries()) {
    const saved = bundle[idx];
    if (saved == null) continue;

    world.terrain.add(region, saved.tiles, false);
    world.structures.add(region, saved.structures);

    for (const [entity, components] of saved.entities) {
      const isHere =
        offline.has(entity) ||
        world.entities.optGet(entity, "position") != null;
      if (isHere) continue;

      if (players.has(entity)) {
        offline.set(entity, components);
      } else {
        world.entities.apply(entity, { type: "create", components });
        world.indexEntities([entity]);
      }
    }
  }
};
