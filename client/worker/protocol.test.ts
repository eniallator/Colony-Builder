import {
  defaultWorldConfig,
  worldConfigUpdateOf,
} from "@little-foundry/shared";
import { describe, expect, it } from "vitest";

import {
  databaseOf,
  isGuestReply,
  isGuestRequest,
  isWorkerReply,
  isWorkerRequest,
} from "./protocol.ts";

describe("isWorkerRequest", () => {
  it.each([
    { type: "open" },
    { type: "open", world: { id: "a", config: defaultWorldConfig } },
    { type: "close" },
    { type: "query" },
    { type: "guest" },
    { type: "configure", update: worldConfigUpdateOf(defaultWorldConfig) },
  ])("accepts %o", request => {
    expect(isWorkerRequest(request)).toBe(true);
  });

  it.each([
    { type: "other" },
    { type: "open", world: { id: "a" } },
    { type: "open", world: { id: "a", config: {} } },
    { type: "configure", update: {} },
    // It has values which can't be changed.
    { type: "configure", update: defaultWorldConfig },
    "close",
  ])("rejects %o", request => {
    expect(isWorkerRequest(request)).toBe(false);
  });
});

describe("isWorkerReply", () => {
  it.each([
    { type: "claimed" },
    { type: "refused" },
    { type: "openFailed" },
    { type: "closed" },
    { type: "saveFailed" },
    { type: "status" },
    { type: "status", worldId: "a" },
  ])("accepts %o", reply => {
    expect(isWorkerReply(reply)).toBe(true);
  });

  it("rejects what it does not know", () => {
    expect(isWorkerReply({ type: "other" })).toBe(false);
  });
});

describe("isGuestRequest", () => {
  it("accepts a guest leaving, and nothing else", () => {
    expect(isGuestRequest({ type: "leave" })).toBe(true);
    expect(isGuestRequest({ type: "close" })).toBe(false);
  });
});

describe("isGuestReply", () => {
  it.each(["full", "badMessage", "noGame"])(
    "accepts being dropped because of %s",
    reason => {
      expect(isGuestReply({ type: "dropped", reason })).toBe(true);
    }
  );

  it("rejects a reason it does not know", () => {
    expect(isGuestReply({ type: "dropped", reason: "other" })).toBe(false);
  });
});

describe("databaseOf", () => {
  it("names a database for each world", () => {
    expect(databaseOf("a")).not.toBe(databaseOf("b"));
  });
});
