import {
  defaultWorldConfig,
  encSemver,
  encWorldConfig,
  unsafeEntityId,
  type WorldConfig,
} from "@little-foundry/shared";
import { describe, expect, it } from "vitest";

import { encIds, IDS_PATH } from "./ids.ts";
import { CONFIG_PATH, openSave } from "./open.ts";
import { memoryStorage } from "./storage.ts";

const [major, minor, patch] = defaultWorldConfig.version;
const other: WorldConfig = {
  ...defaultWorldConfig,
  tasks: {
    ...defaultWorldConfig.tasks,
    maxTasks: defaultWorldConfig.tasks.maxTasks - 1,
  },
};

const storageOf = async (path: string, bytes: Uint8Array<ArrayBuffer>) => {
  const storage = memoryStorage();
  await storage.write(new Map([[path, bytes]]));
  return storage;
};

describe("openSave", () => {
  it("starts a new world on the config given, and saves that config", async () => {
    const storage = memoryStorage();

    const { config, ids } = await openSave(storage, other);

    expect(config).toBe(other);
    expect(ids).toEqual({ nextEntityId: 0, players: new Map() });
    await expect(storage.read(CONFIG_PATH)).resolves.toEqual(
      encWorldConfig.encode(other)
    );
  });

  it("prefers the saved config and ids", async () => {
    const saved = { nextEntityId: unsafeEntityId(4), players: new Map() };
    const storage = await storageOf(CONFIG_PATH, encWorldConfig.encode(other));
    await storage.write(new Map([[IDS_PATH, encIds.encode(saved)]]));

    const { config, ids } = await openSave(storage, defaultWorldConfig);

    expect(config).toEqual(other);
    expect(ids).toEqual(saved);
  });

  it("refuses another major version, however the rest is laid out", async () => {
    const storage = await storageOf(
      CONFIG_PATH,
      encSemver.encode([major + 1, minor, patch])
    );

    await expect(openSave(storage, defaultWorldConfig)).rejects.toThrow(
      "incompatible version"
    );
  });

  it.each([
    [CONFIG_PATH, Uint8Array.of(), "no version"],
    [
      CONFIG_PATH,
      encSemver.encode(defaultWorldConfig.version),
      `decode ${CONFIG_PATH}`,
    ],
    [IDS_PATH, Uint8Array.of(1), `decode ${IDS_PATH}`],
  ])("fails on a corrupt %s", async (path, bytes, message) => {
    const storage = await storageOf(path, bytes);

    await expect(openSave(storage, defaultWorldConfig)).rejects.toThrow(
      message
    );
  });
});
