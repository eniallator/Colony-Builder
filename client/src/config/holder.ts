import { raise } from "niall-utils/core";

import type { ClientConfig } from "./types.ts";

let activeClient: ClientConfig | null = null;

// Makes `config` the one the player's view reads.
export const setClientConfig = (config: ClientConfig): void => {
  activeClient = config;
};

// The client config in force. It throws if none has been set.
export const getClientConfig = (): ClientConfig =>
  activeClient ?? raise(new Error("The client config has not been set"));
