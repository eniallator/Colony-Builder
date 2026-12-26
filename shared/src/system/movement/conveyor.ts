import { mapFilter } from "niall-utils/functional";

import { getWorldConfig } from "../../config/index.ts";
import { posToCornerPos, TILE_BOUNDS } from "../../geometry/bounds/index.ts";
import { facingOf, facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import type { EntityId } from "../../world/entity/id.ts";
import type { StructureRef } from "../../world/game-ref.ts";
import type { RegionId } from "../../world/space/region.ts";
import type { SubTileId } from "../../world/space/sub-tile.ts";
import { conduitHead } from "../../world/structure/helpers.ts";
import type { System } from "../types.ts";

const TURN_RADIUS = 0.5;

// Tiles are keyed by their two whole coordinates, each within half of this.
const TILE_KEY_SIDE = 2 ** 26;
const tileKey = (tileX: number, tileY: number): number =>
  tileX * TILE_KEY_SIDE + tileY;

// Something being carried, with where it is as it moves.
interface Carried {
  id: EntityId;
  x: number;
  y: number;
}

// A belt, as the numbers carrying needs.
interface Belt {
  facing: Facing;
  // The middle of its first tile.
  head: Pos;
  // Its top left corner, and how much room it takes.
  corner: Pos;
  size: Pos;
}

/**
 * Carries what's on a belt along it, towards its middle, a belt at a time and
 * the front of each first. Something with another thing close in front waits for
 * it.
 */
export const conveyorMovementSystem: System = ({ world, time }) => {
  const { speed, centerSnapDistance, spacing } = getWorldConfig().conveyor;
  // How far in tiles something may be, and still be in the way once it has moved.
  const reach = Math.ceil(spacing + time.delta * speed + centerSnapDistance);

  // The belts met, each described once, and the ones covering each tile.
  const belts = new Map<RegionId, Map<SubTileId, Belt | undefined>>();
  const beltsOnTile = new Map<number, Belt[]>();
  const beltOf = ({ regionId, subTileId }: StructureRef): Belt | undefined => {
    const inRegion =
      belts.get(regionId) ?? new Map<SubTileId, Belt | undefined>();
    belts.set(regionId, inRegion);
    if (inRegion.has(subTileId)) return inRegion.get(subTileId);

    const structure = world.structures.optGetStructure(regionId, subTileId);
    const belt: Belt | undefined =
      structure?.type === "conveyor"
        ? {
            facing: structure.data.facing,
            head: conduitHead(structure.worldPos, structure.data),
            corner: posToCornerPos(structure.worldPos, structure.bounds),
            size: structure.bounds,
          }
        : undefined;
    inRegion.set(subTileId, belt);
    return belt;
  };
  const beltsCovering = (tileX: number, tileY: number): Belt[] => {
    const key = tileKey(tileX, tileY);
    const known = beltsOnTile.get(key);
    if (known != null) return known;

    const covering = mapFilter(
      world.lookup.overlapping([tileX + 0.5, tileY + 0.5], TILE_BOUNDS),
      occupant => (occupant.domain === "structure" ? beltOf(occupant) : null)
    );
    beltsOnTile.set(key, covering);
    return covering;
  };

  // What there is to carry, by the belt it is on, and everything which has room,
  // by the tile it started in.
  const carriedOn = new Map<Belt, Carried[]>();
  const inTheWay = new Map<number, Carried[]>();
  for (const id of world.entities.query("conveyable", "position")) {
    const [x, y] = world.entities.get(id, "position");
    const carried: Carried = { id, x, y };
    const [tileX, tileY] = [Math.floor(x), Math.floor(y)];

    if (world.entities.optGet(id, "bounds") != null) {
      const key = tileKey(tileX, tileY);
      const sharing = inTheWay.get(key) ?? [];
      sharing.push(carried);
      inTheWay.set(key, sharing);
    }

    const belt = beltsCovering(tileX, tileY).find(
      ({ corner, size }) =>
        x >= corner[0] &&
        x < corner[0] + size[0] &&
        y >= corner[1] &&
        y < corner[1] + size[1]
    );
    // What isn't simulated stays where it is, still in the way of what comes.
    if (belt != null && world.isSimulated([x, y])) {
      const sharing = carriedOn.get(belt) ?? [];
      sharing.push(carried);
      carriedOn.set(belt, sharing);
    }
  }

  // Whether another thing in front of `carried` is too close to where it is
  // headed. In front is the way the belt runs. Of two in the same spot, the
  // older one counts as in front.
  const isBlocked = (
    carried: Carried,
    facing: Facing,
    nextX: number,
    nextY: number
  ): boolean => {
    const [tileX, tileY] = [Math.floor(nextX), Math.floor(nextY)];
    for (let across = -reach; across <= reach; across++) {
      for (let down = -reach; down <= reach; down++) {
        const nearby =
          inTheWay.get(tileKey(tileX + across, tileY + down)) ?? [];
        for (const other of nearby) {
          if (
            other !== carried &&
            (other.x - nextX) ** 2 + (other.y - nextY) ** 2 < spacing ** 2 &&
            (facingOf([other.x - carried.x, other.y - carried.y]) ??
              (other.id < carried.id ? facing : undefined)) === facing
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };

  for (const [{ facing, head }, onBelt] of carriedOn) {
    const [directionX, directionY] = facingToVec[facing];
    const along = ({ x, y }: Carried) => x * directionX + y * directionY;
    // The front first, so what is behind waits for it where it now is.
    onBelt.sort((a, b) => along(b) - along(a) || a.id - b.id);

    for (const carried of onBelt) {
      // Only what is across the belt, which is the way it pulls to the middle.
      const toCenterX = (1 - Math.abs(directionX)) * (head[0] - carried.x);
      const toCenterY = (1 - Math.abs(directionY)) * (head[1] - carried.y);
      const distFromCenter = Math.abs(toCenterX + toCenterY);

      let stepX: number;
      let stepY: number;
      if (distFromCenter <= centerSnapDistance) {
        stepX = directionX * time.delta * speed + toCenterX;
        stepY = directionY * time.delta * speed + toCenterY;
      } else {
        const turn = Math.min(1, distFromCenter / TURN_RADIUS);
        const pull = Math.sqrt(1 - (1 - turn) ** 2);
        const toCenterLength = Math.hypot(toCenterX, toCenterY);
        stepX =
          (directionX * (1 - turn) + (toCenterX / toCenterLength) * pull) *
          time.delta *
          speed;
        stepY =
          (directionY * (1 - turn) + (toCenterY / toCenterLength) * pull) *
          time.delta *
          speed;
      }
      const nextX = carried.x + stepX;
      const nextY = carried.y + stepY;

      if (!isBlocked(carried, facing, nextX, nextY)) {
        carried.x = nextX;
        carried.y = nextY;
        world.entities.add(carried.id, "position", [nextX, nextY]);
      }
    }
  }
};
