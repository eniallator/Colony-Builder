import {
  getDataConfig,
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
  dirtyTerrain: ReadonlySet<RegionId>
): void => {
  const { loadedSideLength } = getDataConfig().world;
  const regionOf = (id: EntityId) =>
    regionPosToId(worldToRegionPos(world.entities.get(id, "position")));

  for (const [id, player] of players) {
    const position = world.entities.get(id, "position");

    // The world is only loaded again once the camera is in another region.
    // For now the camera is wherever the player is.
    const cameraRegion = regionOf(id);
    const moved = player.cameraRegion !== cameraRegion;
    player.cameraRegion = cameraRegion;
    const around = moved
      ? world.loadWorldAround(position, worldGenerator)
      : regionsAround(worldToRegionPos(position), loadedSideLength);
    // The regions of whatever reaches into those from outside are wanted too.
    const reaching = around
      .flatMap(region => world.lookup.reaching(region))
      .map(occupant =>
        occupant.domain === "structure"
          ? occupant.regionId
          : regionOf(occupant.id)
      );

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
