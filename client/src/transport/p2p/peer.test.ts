import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPeer } from "./peer.ts";

class FakeConnection extends EventTarget {
  static instances: FakeConnection[] = [];

  localDescription: { type: string; sdp: string } | null = null;
  readonly setLocalDescription = vi.fn(() => {
    this.localDescription = { type: "offer", sdp: "mine" };
    return Promise.resolve();
  });
  readonly setRemoteDescription = vi.fn(() => Promise.resolve());
  readonly addIceCandidate = vi.fn(() => Promise.resolve());

  constructor(readonly config: unknown) {
    super();
    FakeConnection.instances.push(this);
  }
}

const peer = () => {
  const signal = vi.fn<(data: string) => void>();
  const made = createPeer([{ urls: ["stun:a"] }], signal);
  const connection =
    FakeConnection.instances.at(-1) ?? raise(new Error("No connection"));
  const said = () =>
    signal.mock.calls.map(([data]): unknown => JSON.parse(data));
  return { peer: made, connection, said };
};

const found = (candidate: object | null) =>
  Object.assign(new Event("icecandidate"), {
    candidate: candidate == null ? null : { toJSON: () => candidate },
  });

beforeEach(() => {
  FakeConnection.instances = [];
  vi.stubGlobal("RTCPeerConnection", FakeConnection);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createPeer", () => {
  it("uses the servers it is given", () => {
    expect(peer().connection.config).toEqual({
      iceServers: [{ urls: ["stun:a"] }],
    });
  });

  it("offers what it describes itself as", async () => {
    const { peer: made, said } = peer();

    await made.offer();

    expect(said()).toEqual([{ type: "offer", sdp: "mine" }]);
  });

  it("says nothing when nothing was described", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { peer: made, connection, said } = peer();
    connection.setLocalDescription.mockResolvedValueOnce(undefined);

    await made.offer();

    expect(log).toHaveBeenCalledOnce();
    expect(said()).toEqual([]);
  });

  it("answers an offer", async () => {
    const { peer: made, connection, said } = peer();

    await made.receive(JSON.stringify({ type: "offer", sdp: "theirs" }));

    expect(connection.setRemoteDescription).toHaveBeenCalledWith({
      type: "offer",
      sdp: "theirs",
    });
    expect(said()).toHaveLength(1);
  });

  it("takes an answer without replying", async () => {
    const { peer: made, connection, said } = peer();

    await made.receive(JSON.stringify({ type: "answer", sdp: "theirs" }));

    expect(connection.setRemoteDescription).toHaveBeenCalledOnce();
    expect(said()).toEqual([]);
  });

  it("swaps the ways it might be reached", async () => {
    const { peer: made, connection, said } = peer();
    const candidate = { candidate: "c", sdpMid: "0", sdpMLineIndex: 0 };

    connection.dispatchEvent(found(candidate));
    connection.dispatchEvent(found(null));
    await made.receive(JSON.stringify({ type: "candidate", ...candidate }));

    expect(said()).toEqual([{ type: "candidate", ...candidate }]);
    expect(connection.addIceCandidate).toHaveBeenCalledWith(candidate);
  });

  it.each(["not json", "{}"])("ignores %o", async data => {
    const { peer: made, connection } = peer();

    await made.receive(data);

    expect(connection.setRemoteDescription).not.toHaveBeenCalled();
    expect(connection.addIceCandidate).not.toHaveBeenCalled();
  });

  it("logs a failure, and carries on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { peer: made, connection } = peer();
    const error = new Error("bad description");
    connection.setRemoteDescription.mockRejectedValueOnce(error);
    const answer = JSON.stringify({ type: "answer", sdp: "theirs" });

    await made.receive(answer);
    await made.receive(answer);

    expect(log).toHaveBeenCalledExactlyOnceWith(error);
    expect(connection.setRemoteDescription).toHaveBeenCalledTimes(2);
  });
});
