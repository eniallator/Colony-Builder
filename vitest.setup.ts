// Imported past the barrel, which would load modules before a test can mock them.
import { defaultClientConfig } from "./client/src/config/defaults.ts";
import { setClientConfig } from "./client/src/config/holder.ts";
import {
  defaultWorldConfig,
  setWorldConfig,
} from "./shared/src/config/index.ts";

// Every test file gets a fresh module registry, so the config is set for each.
setWorldConfig(defaultWorldConfig);
setClientConfig(defaultClientConfig);
