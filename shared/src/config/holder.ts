import { raise } from "niall-utils/core";

import type { DataConfig } from "./types.ts";

let active: DataConfig | null = null;

/** Makes `config` the one the game reads. */
export const setDataConfig = (config: DataConfig): void => {
  active = config;
};

/** Whether a config has been set yet. */
export const hasDataConfig = (): boolean => active != null;

/** The config in force. It throws if none has been set. */
export const getDataConfig = (): DataConfig =>
  active ?? raise(new Error("The data config has not been set"));
