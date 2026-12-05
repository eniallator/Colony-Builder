import { defaultDataConfig, setDataConfig } from "./shared/src/config/index.ts";

// Every test file gets a fresh module registry, so the config is set for each.
setDataConfig(defaultDataConfig);
