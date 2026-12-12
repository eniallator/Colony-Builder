import type { Time } from "#src/system/time";

/** A time with every moment at zero, stepping `delta` seconds. */
export const timeStep = (delta: number): Time => ({
  start: 0,
  lastFrame: 0,
  now: 0,
  delta,
});
