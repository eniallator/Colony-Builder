import {
  dropInventory,
  getDataConfig,
  type Drop,
  type EntityId,
  type Inventory,
  type Item,
  type World,
} from "@colony-builder/shared";
import { Vector } from "vectyped";

import type { EntityParams } from "./types.ts";

const DESTINATION_EPSILON = 1e-3;

/** The item a drop gives this time. */
export const rollDrop = ({ type: tpe, count }: Drop): Item => ({
  type: tpe,
  count:
    count.type === "constant"
      ? count.value
      : Math.round(
          count.min + Math.random() ** count.exponent * (count.max - count.min)
        ),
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
 * How long a processor's work takes one worker, or undefined for something
 * which works nothing. A site is worked as what it will be is built.
 */
export const workDurationOf = (
  world: World,
  processor: EntityId
): number | undefined => {
  const { tasks, processing } = getDataConfig();
  if (world.entities.optGet(processor, "process")?.type === "dismantling") {
    return tasks.dismantleDuration;
  }
  const result = world.entities.optGet(processor, "result");
  const type = world.entities.optGet(processor, "type");
  return (
    result != null
      ? processing.construction.get(result.type)
      : type != null
        ? processing.processors.get(type)
        : undefined
  )?.duration;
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
