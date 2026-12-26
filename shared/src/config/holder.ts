import { raise } from "niall-utils/core";

import type { WorldConfig } from "./types.ts";

let activeWorld: WorldConfig | null = null;

// Makes `config` the one the game reads.
export const setWorldConfig = (config: WorldConfig): void => {
  activeWorld = config;
};

// Whether a config has been set yet.
export const hasWorldConfig = (): boolean => activeWorld != null;

// The config in force. It throws if none has been set.
export const getWorldConfig = (): WorldConfig =>
  activeWorld ?? raise(new Error("The world config has not been set"));
