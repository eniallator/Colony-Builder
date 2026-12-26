import {
  encSproutType,
  getWorldConfig,
  idxToPos,
  isClearAt,
  regionIdToPos,
  regionToWorldPos,
  TILE_BOUNDS,
  type Pos,
  type World,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import { byChance } from "../terrain/chance.ts";
import { besideOf, lakesideGrowths } from "../terrain/lakeside.ts";
import type { ServerSystem } from "./types.ts";

// Whether something which sprouts is on the tile round `centre`.
const isSproutAt = (world: World, centre: Pos): boolean =>
  world.lookup
    .overlapping(centre, TILE_BOUNDS)
    .some(
      occupant =>
        occupant.domain === "structure" &&
        encSproutType.guard(
          world.structures.optGetStructure(
            occupant.regionId,
            occupant.subTileId
          )?.type
        )
    );

/**
 * Every so often, starts new growths on the free tiles beside lakes, keeping
 * them from sprouting side by side.
 */
export const sproutSystem: ServerSystem = ({ world, time }) => {
  const {
    sprouting: { interval, lakeside },
    structures: { growth },
    world: { regionSideLength },
  } = getWorldConfig();
  if (
    Math.floor(time.now / interval) === Math.floor(time.lastFrame / interval)
  ) {
    return;
  }

  // No tile's chance of sprouting can be more than this.
  const mostChance = Object.values(lakeside).reduce(
    (total, { sproutChance }) => total + sproutChance,
    0
  );
  const tileAt = (pos: Pos) => world.terrain.optTileAt(pos);
  for (const id of world.terrain.ids) {
    const origin = regionToWorldPos(regionIdToPos(id));
    if (!world.isSimulated(origin)) continue;
    for (let idx = 0; idx < regionSideLength ** 2; idx++) {
      // Rolled first, so most tiles are never looked at.
      const roll = Math.random();
      if (roll >= mostChance) continue;

      const corner = vector.add(origin, idxToPos(idx, regionSideLength));
      const sprout = byChance(
        lakesideGrowths(corner, tileAt).map(({ type, sproutChance }) => ({
          type,
          chance: sproutChance,
        })),
        roll
      );
      if (sprout == null) continue;

      const centre = vector.add(corner, 0.5);
      if (
        !isClearAt(world, centre, TILE_BOUNDS, []) ||
        besideOf(centre).some(near => isSproutAt(world, near))
      ) {
        continue;
      }
      world.structures.addStructureAt(centre, {
        type: sprout.type,
        data: { growthEndsAt: time.now + growth[sprout.type].duration },
      });
    }
  }
};
