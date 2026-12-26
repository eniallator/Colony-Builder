import type { BinaryEncodable, CodecValue } from "../encoding/index.ts";
import { getWorldConfig } from "./holder.ts";
import type { WorldConfig } from "./types.ts";

/**
 * An encoding built from the config in force, once there is one. It is built on
 * first use and again whenever the config changes, so it can be declared where
 * the config is not yet known.
 */
export const encWithConfig = <const T extends CodecValue>(
  build: (config: WorldConfig) => BinaryEncodable<T>
): BinaryEncodable<T> => {
  let built: { config: WorldConfig; enc: BinaryEncodable<T> } | null = null;
  const current = (): BinaryEncodable<T> => {
    const config = getWorldConfig();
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
