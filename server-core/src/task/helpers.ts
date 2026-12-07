import {
  dropInventory,
  getDataConfig,
  type Drop,
  type Inventory,
  type Item,
  type World,
} from "@colony-builder/shared";
import { Vector } from "vectyped";

import type { EntityParams } from "./types.ts";

const DESTINATION_EPSILON = 1e-3;

export const randIntRange = (
  start: number,
  end: number,
  exp: number = 1
): number => Math.round(start + Math.random() ** exp * (end - start));

/** The item a drop gives this time. */
export const rollDrop = ({ type: tpe, count }: Drop): Item => ({
  type: tpe,
  count:
    count.type === "constant"
      ? count.value
      : randIntRange(count.min, count.max, count.exponent),
});

export const centreOf = (tile: Vector<2>): Vector<2> =>
  Vector.fill(2, 0.5).add(tile);

export const isInRange = (
  entity: EntityParams,
  point: Vector<2>,
  radius: number = getDataConfig().tasks.radius
): boolean => entity.position.sqrDistTo(point) <= radius ** 2;

export const destinationFor = (
  entity: EntityParams,
  point: Vector<2>,
  radius: number = getDataConfig().tasks.radius
): Vector<2> =>
  point
    .copy()
    .lerp(
      (radius - DESTINATION_EPSILON) / entity.position.distTo(point),
      entity.position
    );

export const approach = (
  world: World,
  entity: EntityParams,
  point: Vector<2>,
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
  position: Vector<2>,
  world: World,
  fill: (into: Inventory) => void
): void => {
  const into = inventory ?? { items: {} };
  fill(into);
  if (inventory == null) dropInventory(into, position, world, id);
};
