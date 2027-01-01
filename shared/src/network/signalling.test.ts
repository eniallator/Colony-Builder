import { describe, expect, it } from "vitest";

import {
  isDispatchError,
  isDispatchReply,
  isDispatchRequest,
  isIceServer,
  isMemberRequest,
  isRoomRequest,
} from "./signalling.ts";

describe("isIceServer", () => {
  it.each([
    { urls: ["stun:a"] },
    { urls: ["turn:a"], username: "u", credential: "c" },
  ])("accepts %o", server => {
    expect(isIceServer(server)).toBe(true);
  });

  it("rejects one without a list of addresses", () => {
    expect(isIceServer({ urls: "stun:a" })).toBe(false);
  });
});

describe("isDispatchRequest", () => {
  it.each([
    { type: "create", version: 1, secret: "s" },
    { type: "create", version: 1, password: "p", secret: "s" },
    { type: "join", version: 1, code: "c" },
    { type: "join", version: 1, code: "c", password: "p" },
    { type: "joinInvite", version: 1, token: "t" },
    { type: "signal", data: "d" },
    { type: "signal", to: "guest", data: "d" },
    { type: "lock", locked: true },
    { type: "setPassword" },
    { type: "setPassword", password: "p" },
    { type: "newInvite" },
  ])("accepts %o", request => {
    expect(isDispatchRequest(request)).toBe(true);
  });

  it.each([
    { type: "other" },
    { type: "create" },
    { type: "create", version: 1 },
    { type: "join", version: 1 },
    { type: "joinInvite", version: 1 },
    { type: "signal" },
  ])("rejects %o", request => {
    expect(isDispatchRequest(request)).toBe(false);
  });
});

describe("isRoomRequest", () => {
  it.each([
    { type: "lock", locked: true },
    { type: "setPassword" },
    { type: "setPassword", password: "p" },
    { type: "newInvite" },
    { type: "closeRoom" },
    { type: "remove", guest: "g" },
  ])("accepts a host's %o", request => {
    expect(isRoomRequest(request)).toBe(true);
  });

  it.each([{ type: "signal", data: "d" }, { type: "lock" }])(
    "rejects %o",
    request => {
      expect(isRoomRequest(request)).toBe(false);
    }
  );
});

describe("isMemberRequest", () => {
  it.each([
    { type: "rejoin" },
    { type: "signal", data: "d" },
    { type: "lock", locked: true },
  ])("accepts %o, asked from inside a room", request => {
    expect(isMemberRequest(request)).toBe(true);
  });

  it.each([
    { type: "create", version: 1, secret: "s" },
    { type: "join", version: 1, code: "c" },
    { type: "signal" },
  ])("rejects %o", request => {
    expect(isMemberRequest(request)).toBe(false);
  });
});

describe("isDispatchReply", () => {
  it.each([
    { type: "created", code: "c", token: "t" },
    { type: "joined", iceServers: [], publicHostId: "h" },
    { type: "guest", id: "g", iceServers: [{ urls: ["stun:a"] }] },
    { type: "guestLeft", id: "g" },
    { type: "closed" },
    { type: "signal", data: "d" },
    { type: "signal", from: "g", data: "d" },
    { type: "error", error: "refused" },
  ])("accepts %o", reply => {
    expect(isDispatchReply(reply)).toBe(true);
  });

  it("rejects what it does not know", () => {
    expect(isDispatchReply({ type: "other" })).toBe(false);
  });
});

describe("isDispatchError", () => {
  it("rejects a reason it does not know", () => {
    expect(isDispatchError("other")).toBe(false);
  });
});
