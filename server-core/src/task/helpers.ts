import {
  dropInventory,
  getDataConfig,
  type Drop,
  type Inventory,
  type Item,
  type Pos,
  type World,
} from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { EntityParams } from "./types.ts";

const DESTINATION_EPSILON = 1e-3;

/** The item a drop gives this time. */
export const rollDrop = ({ type, count }: Drop): Item => ({
  type,
  count:
    count.type === "constant"
      ? count.value
      : Math.round(
          count.min + Math.random() ** count.exponent * (count.max - count.min)
        ),
});

export const centreOf = (tile: Pos): Pos => vector.add(tile, 0.5);

export const isInRange = (
  entity: EntityParams,
  point: Pos,
  radius: number = getDataConfig().tasks.radius
): boolean => vector.sqrDistTo(entity.position, point) <= radius ** 2;

export const destinationFor = (
  entity: EntityParams,
  point: Pos,
  radius: number = getDataConfig().tasks.radius
): Pos =>
  pipe(
    point,
    vector.lerp(
      (radius - DESTINATION_EPSILON) / vector.distTo(entity.position, point),
      entity.position
    )
  );

export const approach = (
  world: World,
  entity: EntityParams,
  point: Pos,
  radius?: number
): boolean => {
  if (isInRange(entity, point, radius)) return true;
  if (world.entities.optGet(entity.id, "destination") == null) {
    world.entities.add(
      entity.id,
      "destination",
      destinationFor(entity, point, radius)
    );
  }
  return false;
};

/**
 * Advances a task which takes `duration` in range of its target, losing any
 * progress out of range.
 */
export const tickTimer = (
  task: { endsAt?: number | undefined },
  inRange: boolean,
  now: number,
  duration: number = getDataConfig().tasks.duration
): { done: boolean; changed: boolean } => {
  if (!inRange) {
    const changed = task.endsAt != null;
    task.endsAt = undefined;
    return { done: false, changed };
  }

  const changed = task.endsAt == null;
  task.endsAt ??= now + duration;

  // With no duration, it is done on the tick which starts it.
  return { done: now >= task.endsAt, changed };
};

/**
 * Has `fill` put what was gathered into the entity's inventory. An entity
 * without one drops it all at `position` instead.
 */
export const collect = (
  { id, inventory }: EntityParams,
  position: Pos,
  world: World,
  fill: (into: Inventory) => void
): void => {
  const into = inventory ?? { items: {} };
  fill(into);
  if (inventory == null) dropInventory(into, position, world, id);
};
