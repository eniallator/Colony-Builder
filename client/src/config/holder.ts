import { loadClientConfig } from "./saved.ts";
import type { ClientConfig } from "./types.ts";

let activeClient: ClientConfig = loadClientConfig();

// Makes `config` the one the player's view reads.
export const setClientConfig = (config: ClientConfig): void => {
  activeClient = config;
};

// The client config in force.
export const getClientConfig = (): ClientConfig => activeClient;
