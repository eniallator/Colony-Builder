import {
  getDataConfig,
  regionPosToId,
  regionsAround,
  worldToRegionPos,
  type EntityId,
  type WorldGenerator,
} from "@colony-builder/shared";
import { mapFilter } from "niall-utils/functional";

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
    const cameraRegion = regionPosToId(worldToRegionPos(position));
    const moved = player.cameraRegion !== cameraRegion;
    player.cameraRegion = cameraRegion;
    const around = moved
      ? world.loadWorld(position, worldGenerator)
      : regionsAround(worldToRegionPos(position), loadedSideLength);
    // Whatever reaches into those regions from outside is sent as well.
    const reaching = around.flatMap(region => world.lookup.reaching(region));

    if (moved) {
      const unsent = new Set([
        ...around,
        ...mapFilter(reaching, occupant =>
          occupant.domain === "structure" ? occupant.regionId : null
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
      ...world.entitiesAround(position, loadedSideLength),
      ...mapFilter(reaching, occupant =>
        occupant.domain === "entity" ? occupant.id : null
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
