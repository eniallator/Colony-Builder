import { defaultWorldConfig } from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { databaseOf, isWorkerReply, isWorkerRequest } from "./protocol.ts";

describe("isWorkerRequest", () => {
  it.each([
    { type: "open" },
    { type: "open", world: { id: "a", config: defaultWorldConfig } },
    { type: "close" },
    { type: "query" },
  ])("accepts %o", request => {
    expect(isWorkerRequest(request)).toBe(true);
  });

  it.each([
    { type: "other" },
    { type: "open", world: { id: "a" } },
    { type: "open", world: { id: "a", config: {} } },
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

describe("databaseOf", () => {
  it("names a database for each world", () => {
    expect(databaseOf("a")).not.toBe(databaseOf("b"));
  });
});
