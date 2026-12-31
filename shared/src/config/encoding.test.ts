import { describe, expect, it, vi } from "vitest";

import type { BinaryEncodable } from "../encoding/index.ts";
import { defaultWorldConfig } from "./defaults.ts";
import { encWithConfig } from "./encoding.ts";
import { setWorldConfig } from "./holder.ts";

const fakeEnc = () => {
  const guard = vi.fn(() => true);
  const enc = {
    guard: guard as unknown as BinaryEncodable<number>["guard"],
    codec: {
      size: vi.fn(() => 1),
      write: vi.fn(),
      read: vi.fn(() => 2),
    },
    encode: vi.fn(() => new Uint8Array([3])),
    decode: vi.fn(() => 4),
  };
  return { enc, guard };
};

describe("encWithConfig", () => {
  it("passes everything on to what is built from the config", () => {
    const { enc, guard } = fakeEnc();
    const made = encWithConfig(() => enc);
    const cursor = {} as never; // as-never-needed: only passed along
    const bytes = new Uint8Array();

    expect(made.guard(0)).toBe(true);
    expect(made.codec.size(5)).toBe(1);
    made.codec.write(cursor, 6);
    expect(made.codec.read(cursor)).toBe(2);
    expect(made.encode(7)).toEqual(new Uint8Array([3]));
    expect(made.decode(bytes)).toBe(4);

    expect(guard).toHaveBeenCalledWith(0);
    expect(enc.codec.size).toHaveBeenCalledWith(5);
    expect(enc.codec.write).toHaveBeenCalledWith(cursor, 6);
    expect(enc.codec.read).toHaveBeenCalledWith(cursor);
    expect(enc.encode).toHaveBeenCalledWith(7);
    expect(enc.decode).toHaveBeenCalledWith(bytes);
  });

  it("builds on first use, and again only once the config changes", () => {
    const build = vi.fn(() => fakeEnc().enc);
    const made = encWithConfig(build);
    setWorldConfig(defaultWorldConfig);
    expect(build).not.toHaveBeenCalled();

    made.guard(0);
    made.guard(0);
    expect(build).toHaveBeenCalledExactlyOnceWith(defaultWorldConfig);

    const changed = { ...defaultWorldConfig };
    setWorldConfig(changed);
    made.guard(0);
    expect(build).toHaveBeenLastCalledWith(changed);
    expect(build).toHaveBeenCalledTimes(2);
  });
});
