import {
  getWorldConfig,
  regionPosToId,
  regionsAround,
  worldToRegionPos,
  type EntityId,
  type RegionId,
  type WorldChanges,
  type WorldGenerator,
} from "@colony-builder/shared";

import type { State } from "../state.ts";

export const streamToPlayers = (
  { world, players }: State,
  worldGenerator: WorldGenerator,
  changes: WorldChanges,
  dirtyTerrain: ReadonlySet<RegionId>,
  isReady: (region: RegionId) => boolean
): void => {
  const { loadedSideLength } = getWorldConfig().world;
  const regionOf = (id: EntityId) =>
    regionPosToId(worldToRegionPos(world.entities.get(id, "position")));

  for (const [id, player] of players) {
    const position = world.entities.get(id, "position");

    const around = regionsAround(
      worldToRegionPos(position),
      loadedSideLength
    ).filter(isReady);
    world.loadRegions(around, worldGenerator);
    // The regions of whatever reaches into those from outside are wanted too.
    const reaching = around
      .flatMap(region => world.lookup.reaching(region))
      .map(occupant =>
        occupant.domain === "structure"
          ? occupant.regionId
          : regionOf(occupant.id)
      )
      .filter(isReady);

    const unsent = new Set([...around, ...reaching])
      .difference(player.loadedRegions)
      .union(player.loadedRegions.intersection(dirtyTerrain));
    world.loadRegions(unsent, worldGenerator);

    const { snapshot, removed } = world.takeUpdate(
      unsent,
      player.loadedRegions,
      changes
    );
    if (snapshot.size > 0 || removed.size > 0) {
      player.send({ type: "regions", snapshot, removed });
    }
    player.loadedRegions = player.loadedRegions.union(unsent);
  }
};
