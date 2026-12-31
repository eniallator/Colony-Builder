import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { indexedDbStorage, readSaved } from "./storage.ts";

// A database held in memory, with as much of the API as is used.
const fakeIndexedDb = () => {
  const files = new Map<string, unknown>();
  const stores: string[] = [];
  const failing = { open: false, commit: false };

  const close = vi.fn();
  const database = {
    close,
    createObjectStore: (name: string) => {
      stores.push(name);
    },
    transaction: () => {
      const staged = new Map<string, unknown>();
      const transaction = Object.assign(new EventTarget(), {
        error: null,
        objectStore: () => ({
          get: (path: string) => ({ result: files.get(path) }),
          put: (file: unknown, path: string) => staged.set(path, file),
        }),
      });
      queueMicrotask(() => {
        if (!failing.commit) {
          for (const [path, file] of staged) files.set(path, file);
        }
        transaction.dispatchEvent(
          new Event(failing.commit ? "abort" : "complete")
        );
      });
      return transaction;
    },
  };

  const open = vi.fn(() => {
    const request = Object.assign(new EventTarget(), {
      result: database,
      error: null,
    });
    queueMicrotask(() => {
      if (failing.open) {
        request.dispatchEvent(new Event("error"));
        return;
      }
      if (stores.length === 0) {
        request.dispatchEvent(new Event("upgradeneeded"));
      }
      request.dispatchEvent(new Event("success"));
    });
    return request;
  });

  return { open, close, files, stores, failing };
};

let fake = fakeIndexedDb();

beforeEach(() => {
  fake = fakeIndexedDb();
  vi.stubGlobal("indexedDB", { open: fake.open });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readSaved", () => {
  it("reads a file, then lets the database go", async () => {
    fake.files.set("a.data", Uint8Array.of(1));

    await expect(readSaved("save", "a.data")).resolves.toEqual(
      Uint8Array.of(1)
    );
    expect(fake.close).toHaveBeenCalledOnce();
  });

  it("lets it go even when the file can't be read", async () => {
    fake.files.set("a.data", "text");

    await expect(readSaved("save", "a.data")).rejects.toThrow("not bytes");
    expect(fake.close).toHaveBeenCalledOnce();
  });
});

describe("indexedDbStorage", () => {
  it("reads nothing for a file which was never written", async () => {
    await expect(
      indexedDbStorage("save").read("a.data")
    ).resolves.toBeUndefined();
  });

  it("reads back what was written, even by an earlier storage", async () => {
    await indexedDbStorage("save").write(
      new Map([["a/b.data", Uint8Array.of(1, 2)]])
    );

    await expect(indexedDbStorage("save").read("a/b.data")).resolves.toEqual(
      Uint8Array.of(1, 2)
    );
    expect(fake.stores).toHaveLength(1);
  });

  it("opens the database once", async () => {
    const storage = indexedDbStorage("save");

    await storage.read("a.data");
    await storage.read("b.data");

    expect(fake.open).toHaveBeenCalledOnce();
  });

  it("writes nothing of a save which is aborted", async () => {
    fake.failing.commit = true;

    await expect(
      indexedDbStorage("save").write(new Map([["a.data", Uint8Array.of(1)]]))
    ).rejects.toThrow("aborted");
    expect(fake.files.size).toBe(0);
  });

  it("fails when the database cannot be opened", async () => {
    fake.failing.open = true;

    await expect(indexedDbStorage("save").read("a.data")).rejects.toThrow(
      "Could not open"
    );
  });

  it("fails on an entry which is not bytes", async () => {
    fake.files.set("a.data", "text");

    await expect(indexedDbStorage("save").read("a.data")).rejects.toThrow(
      "not bytes"
    );
  });
});
