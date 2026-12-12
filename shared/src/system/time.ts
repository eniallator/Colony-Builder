import { clamp } from "niall-utils/math";

import { getDataConfig } from "../config/index.ts";
import {
  encNumber,
  encObjectOf,
  type EncodableWritableType,
} from "../encoding/index.ts";

// All in seconds. Written to every frame/tick, hence the writable type.
export const encTime = encObjectOf({
  start: encNumber("f64"),
  lastFrame: encNumber("f64"),
  now: encNumber("f64"),
  delta: encNumber("f64"),
});
export type Time = EncodableWritableType<typeof encTime>;

/**
 * Moves `time` on to `nowMs`, a time in milliseconds such as `Date.now()`. The
 * step is no more than the config's `maxDelta`, so a long pause isn't stepped
 * through at once, and never backwards.
 */
export const advanceTime = (time: Time, nowMs: number): void => {
  time.lastFrame = time.now;
  time.now = nowMs / 1000;
  time.delta = clamp(
    time.now - time.lastFrame,
    0,
    getDataConfig().time.maxDelta
  );
};
