import { isAnyRecord } from "deep-guards";
import { raise, tuple } from "niall-utils/core";
import { mapObject } from "niall-utils/data";

import {
  encWorldConfigUpdate,
  type WorldConfig,
  type WorldConfigUpdate,
} from "./types.ts";

// Just the changeable values, leaving behind anything else which is there.
export const worldConfigUpdateOf = (
  update: WorldConfigUpdate
): WorldConfigUpdate =>
  encWorldConfigUpdate.decode(encWorldConfigUpdate.encode(update)) ??
  raise(new Error("The world config update could not be decoded"));

// `base` with what `change` has of it taken up, at whatever depth.
const mergeEach = (base: unknown, change: unknown): unknown =>
  change === undefined
    ? base
    : isAnyRecord(base) && isAnyRecord(change)
      ? mapObject<typeof base, typeof base>(base, ([key, value]) =>
          tuple(key, mergeEach(value, change[key]))
        )
      : change;

// `config` with the changeable values of `changed` taken up.
export const applyWorldConfigUpdate = (
  config: WorldConfig,
  changed: WorldConfigUpdate
): WorldConfig => {
  const update = worldConfigUpdateOf(changed);

  return {
    ...(mergeEach(config, update) as WorldConfig),
    // Taken whole, so that an item can be added or taken out.
    player: update.player,
  };
};
