// @vitest-environment node
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fileStorage } from "./storage.ts";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "save-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("fileStorage", () => {
  it("reads nothing for a file which was never written", async () => {
    await expect(fileStorage(root).read("missing.data")).resolves.toBe(
      undefined
    );
  });

  it("reads back what it wrote, in directories of its own", async () => {
    const storage = fileStorage(root);

    await storage.write(new Map([["a/b.data", Uint8Array.of(1, 2)]]));

    const read = await storage.read("a/b.data");
    expect([...(read ?? [])]).toEqual([1, 2]);
  });

  it("replaces a file, leaving nothing else behind", async () => {
    const storage = fileStorage(root);

    await storage.write(new Map([["a.data", Uint8Array.of(1)]]));
    await storage.write(new Map([["a.data", Uint8Array.of(2)]]));

    const read = await storage.read("a.data");
    expect([...(read ?? [])]).toEqual([2]);
    await expect(readdir(root)).resolves.toEqual(["a.data"]);
  });

  it("fails on a file which cannot be read", async () => {
    await expect(fileStorage(root).read(".")).rejects.toThrow();
  });
});
