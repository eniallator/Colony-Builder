import {
  getDataConfig,
  regionsAround,
  worldPosToRegionIds,
  worldToRegionPos,
  type EntityId,
  type WorldGenerator,
} from "@colony-builder/shared";

import type { State } from "../state.ts";

export const streamToPlayers = (
  { world, players }: State,
  worldGenerator: WorldGenerator,
  dirtyEntities: ReadonlySet<EntityId>
): void => {
  const { loadedSideLength } = getDataConfig().world;

  for (const [id, player] of players) {
    const position = world.entities.get(id, "position");

    // The regions are only gone through again once the camera is in another.
    // For now the camera is wherever the player is.
    const [cameraRegion] = worldPosToRegionIds(position.x(), position.y());
    const moved = player.cameraRegion !== cameraRegion;
    player.cameraRegion = cameraRegion;
    const around = moved
      ? world.loadWorld(position.x(), position.y(), worldGenerator)
      : regionsAround(
          ...worldToRegionPos(position.x(), position.y()),
          loadedSideLength
        );
    // Whatever reaches into those regions from outside is sent as well.
    const reaching = around.flatMap(region => world.lookup.reaching(region));

    if (moved) {
      const unsent = new Set([
        ...around,
        ...reaching.flatMap(occupant =>
          occupant.domain === "structure" ? [occupant.regionId] : []
        ),
      ]).difference(player.loadedRegions);

      if (unsent.size > 0) {
        player.send({
          type: "load",
          snapshot: world.takeSnapshot([...unsent]),
        });
        player.loadedRegions = player.loadedRegions.union(unsent);
      }
    }

    // Entities the client has that changed since it was sent them
    const changed = player.loadedEntities.intersection(dirtyEntities);
    const despawned = new Set(
      changed
        .values()
        .filter(id => world.entities.optGet(id, "position") == null)
    );
    const upToDate = player.loadedEntities.difference(dirtyEntities);

    const unsentEntities = new Set([
      ...world.entitiesAround(position.x(), position.y(), loadedSideLength),
      ...reaching.flatMap(occupant =>
        occupant.domain === "entity" ? [occupant.id] : []
      ),
    ]).difference(upToDate);

    if (unsentEntities.size > 0 || despawned.size > 0) {
      player.send({
        type: "entities",
        snapshot: world.entities.takeSnapshot([...unsentEntities]),
        despawned,
      });
    }
    player.loadedEntities = upToDate.union(unsentEntities);
  }
};
