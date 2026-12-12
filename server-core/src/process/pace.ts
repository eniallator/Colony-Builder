import {
  getDataConfig,
  progressOf,
  type ActiveProcess,
  type DismantlingProcess,
  type EntityId,
  type World,
} from "@colony-builder/shared";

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
 * `process` as it goes at `now` with `workers`, which takes `duration` for one.
 * The nth worker adds 1/n of the first's speed. With none, it is left as far on
 * as it is.
 */
export const pacedBy = <T extends ActiveProcess | DismantlingProcess>(
  process: T,
  workers: Set<EntityId>,
  duration: number,
  now: number
): T => {
  const progress = progressOf(process, now);
  let speed = 0;
  for (let worker = 1; worker <= workers.size; worker++) speed += 1 / worker;
  return {
    ...process,
    progress,
    pace:
      workers.size > 0
        ? {
            at: now,
            endsAt: now + ((1 - progress) * duration) / speed,
            workers,
          }
        : undefined,
  };
};
