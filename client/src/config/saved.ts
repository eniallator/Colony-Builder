import {
  isArrayOf,
  isRecordOf,
  isString,
  isTupleOf,
  isUnknown,
} from "deep-guards";
import { attempt } from "niall-utils/core";

import { defaultClientConfig } from "./defaults.ts";
import { encClientConfig, type ClientConfig } from "./types.ts";

// Where the browser keeps what its player has changed.
const SETTINGS_KEY = "settings";

const isObject = isRecordOf(isString);
// Each value which was changed, after the keys leading to it.
const isChanges = isArrayOf(isTupleOf(isArrayOf(isString), isUnknown));

const hasSameKeys = (a: object, b: object): boolean =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => Object.hasOwn(b, key));

// What of `value` differs from `base`. Objects of another shape are kept whole.
const changesFrom = (
  base: unknown,
  value: unknown,
  path: string[] = []
): [string[], unknown][] => {
  if (isObject(base) && isObject(value) && hasSameKeys(base, value)) {
    return Object.keys(value).flatMap(key =>
      changesFrom(base[key], value[key], [...path, key])
    );
  }
  return base === value ? [] : [[path, value]];
};

// `target` with `value` at `path`, if there is such a place.
const withValue = (
  target: unknown,
  [key, ...rest]: readonly string[],
  value: unknown
): unknown => {
  if (key == null) return value;
  return isObject(target) && Object.hasOwn(target, key)
    ? { ...target, [key]: withValue(target[key], rest, value) }
    : target;
};

// The default client config, with what this browser's player has changed.
export const loadClientConfig = (): ClientConfig => {
  const stored = localStorage.getItem(SETTINGS_KEY) ?? "[]";
  const changes = attempt(() => JSON.parse(stored) as unknown);
  if (!isChanges(changes)) return defaultClientConfig;

  // A change which would leave the config invalid is passed over.
  return changes.reduce<ClientConfig>((config, [path, value]) => {
    const changed = withValue(config, path, value);
    return encClientConfig.guard(changed) ? changed : config;
  }, defaultClientConfig);
};

// Keeps only how `config` differs from the default.
export const saveClientConfig = (config: ClientConfig): void => {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify(changesFrom(defaultClientConfig, config))
  );
};
