import {
  encSemver,
  encWorldConfig,
  unsafeEntityId,
  type WorldConfig,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";

import { encIds, IDS_PATH, type Ids } from "./ids.ts";
import type { SaveStorage } from "./storage.ts";

export const CONFIG_PATH = "config.data";

export const saveConfig = (
  storage: SaveStorage,
  config: WorldConfig
): Promise<void> =>
  storage.write(new Map([[CONFIG_PATH, encWorldConfig.encode(config)]]));

// The saved config, or else `fallback`, which is then saved.
const openConfig = async (
  storage: SaveStorage,
  fallback: WorldConfig
): Promise<WorldConfig> => {
  const bytes = await storage.read(CONFIG_PATH);
  if (bytes == null) {
    await saveConfig(storage, fallback);
    return fallback;
  }

  // The version is read alone, as the rest may be laid out differently.
  const [major] =
    encSemver.decode(
      bytes.subarray(0, encSemver.codec.size(fallback.version))
    ) ?? raise(new Error("The save has no version"));
  if (major !== fallback.version[0]) {
    raise(new Error(`The save is of an incompatible version: ${major}`));
  }

  return (
    encWorldConfig.decode(bytes) ??
    raise(new Error(`Could not decode ${CONFIG_PATH}`))
  );
};

// What a game starts from: its saved config and ids, or those of a new world.
export const openSave = async (
  storage: SaveStorage,
  fallback: WorldConfig
): Promise<{ config: WorldConfig; ids: Ids }> => {
  const config = await openConfig(storage, fallback);
  const bytes = await storage.read(IDS_PATH);
  const ids =
    bytes == null
      ? { nextEntityId: unsafeEntityId(0), players: new Map() }
      : (encIds.decode(bytes) ??
        raise(new Error(`Could not decode ${IDS_PATH}`)));

  return { config, ids };
};
