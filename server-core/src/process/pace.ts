import {
  progressOf,
  type ActiveProcess,
  type DismantlingProcess,
  type EntityId,
} from "@colony-builder/shared";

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
