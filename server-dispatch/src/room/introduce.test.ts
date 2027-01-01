import { describe, expect, it } from "vitest";

import { introduce, reintroduce } from "./introduce.ts";
import { fakeServices, GUEST, HOST } from "#test/room";

const hostTold = [
  HOST,
  { type: "guest", id: GUEST, iceServers: [{ urls: [HOST] }] },
];

describe("introduce", () => {
  it("tells the host of the guest, with servers of their own", async () => {
    const { services, published } = fakeServices();

    await introduce(services, HOST, GUEST);

    expect(published).toEqual([hostTold]);
  });
});

describe("reintroduce", () => {
  it("tells the host, and then the guest to connect", async () => {
    const { services, published } = fakeServices();

    await reintroduce(services, HOST, GUEST);

    expect(published).toEqual([
      hostTold,
      [GUEST, { type: "reopened", iceServers: [{ urls: [GUEST] }] }],
    ]);
  });
});
