import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { opfsStorage } from "./storage.ts";

// A file system held in memory, with as much of the API as is used.
const fakeDirectory = () => {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const directories = new Set<string>();
  const missing = () => new DOMException("No such entry", "NotFoundError");

  const directoryAt = (prefix: string): object => ({
    getDirectoryHandle: (name: string, { create }: { create: boolean }) => {
      const path = `${prefix}${name}/`;
      if (create) directories.add(path);
      return directories.has(path)
        ? Promise.resolve(directoryAt(path))
        : Promise.reject(missing());
    },
    getFileHandle: (name: string, { create }: { create: boolean }) => {
      const path = `${prefix}${name}`;
      if (!create && !files.has(path)) return Promise.reject(missing());
      return Promise.resolve({
        getFile: () => Promise.resolve(new Blob([files.get(path) ?? ""])),
        createWritable: () =>
          Promise.resolve({
            write: (bytes: Uint8Array<ArrayBuffer>) => {
              files.set(path, bytes);
              return Promise.resolve();
            },
            close: () => Promise.resolve(),
          }),
      });
    },
  });

  return directoryAt("");
};

const getDirectory = vi.fn();

beforeEach(() => {
  getDirectory.mockReset().mockResolvedValue(fakeDirectory());
  vi.stubGlobal("navigator", { storage: { getDirectory } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("opfsStorage", () => {
  it.each(["a.data", "a/b.data"])(
    "reads nothing for %s, which was never written",
    async path => {
      await expect(opfsStorage().read(path)).resolves.toBeUndefined();
    }
  );

  it("reads back what it wrote, in directories of its own", async () => {
    const storage = opfsStorage();

    await storage.write(new Map([["a/b.data", Uint8Array.of(1, 2)]]));

    const read = await storage.read("a/b.data");
    expect([...(read ?? [])]).toEqual([1, 2]);
  });

  it("fails when the file system does", async () => {
    const error = new Error("Not allowed");
    getDirectory.mockRejectedValue(error);

    await expect(opfsStorage().read("a.data")).rejects.toBe(error);
  });
});
