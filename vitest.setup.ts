// Imported past the barrel, which would load modules before a test can mock them.
import {
  defaultWorldConfig,
  setWorldConfig,
} from "./shared/src/config/index.ts";

// Every test file gets a fresh module registry, so the config is set for each.
setWorldConfig(defaultWorldConfig);

// An error which is only logged still fails the run. Thrown from a microtask,
// so that the code which logged it can't catch it.
const logError = console.error;
console.error = (...data: unknown[]) => {
  logError(...data);
  queueMicrotask(() => {
    throw new Error(`Unexpected console.error: ${String(data[0])}`);
  });
};
