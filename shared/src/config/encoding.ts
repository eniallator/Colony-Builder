import type { BinaryEncodable, CodecValue } from "../encoding/index.ts";
import { getDataConfig } from "./holder.ts";
import type { DataConfig } from "./types.ts";

/**
 * An encoding built from the config in force, once there is one. It is built on
 * first use and again whenever the config changes, so it can be declared where
 * the config is not yet known.
 */
export const encWithConfig = <const T extends CodecValue>(
  build: (config: DataConfig) => BinaryEncodable<T>
): BinaryEncodable<T> => {
  let built: { config: DataConfig; enc: BinaryEncodable<T> } | null = null;
  const current = (): BinaryEncodable<T> => {
    const config = getDataConfig();
    if (built?.config !== config) built = { config, enc: build(config) };
    return built.enc;
  };

  return {
    guard: (value): value is T => current().guard(value),
    codec: {
      size: value => current().codec.size(value),
      write: (cursor, value) => {
        current().codec.write(cursor, value);
      },
      read: cursor => current().codec.read(cursor),
    },
    encode: value => current().encode(value),
    decode: bytes => current().decode(bytes),
  };
};
