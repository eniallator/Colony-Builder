import { unsafeRawToken } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connectDispatch } from "./dispatch.ts";

class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static instances: FakeSocket[] = [];

  readyState = 0;
  readonly send = vi.fn<(data: string) => void>();
  readonly close = vi.fn();

  constructor(readonly url: string) {
    super();
    FakeSocket.instances.push(this);
  }
}

const request = {
  type: "joinInvite",
  version: 1,
  token: unsafeRawToken("token"),
} as const;

const connect = () => {
  const reply = vi.fn();
  const closed = vi.fn();
  const dispatch = connectDispatch("ws://dispatch", request, {
    reply,
    closed,
  });
  const socket =
    FakeSocket.instances.at(-1) ?? raise(new Error("No socket was made"));
  const open = () => {
    socket.readyState = FakeSocket.OPEN;
    socket.dispatchEvent(new Event("open"));
  };
  return { dispatch, socket, open, reply, closed };
};

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connectDispatch", () => {
  it("asks its request once the socket is up", () => {
    const { socket, open } = connect();
    expect(socket.url).toBe("ws://dispatch");
    expect(socket.send).not.toHaveBeenCalled();

    open();

    expect(socket.send).toHaveBeenCalledExactlyOnceWith(
      JSON.stringify(request)
    );
  });

  it("only sends while up", () => {
    const { dispatch, socket, open } = connect();
    dispatch.send({ type: "signal", data: "early" });
    open();

    dispatch.send({ type: "signal", data: "later" });

    expect(socket.send).toHaveBeenCalledTimes(2);
    expect(socket.send).toHaveBeenLastCalledWith(
      JSON.stringify({ type: "signal", data: "later" })
    );
  });

  it("passes on replies, and nothing else", () => {
    const { socket, reply } = connect();

    for (const data of ["not json", "{}", '{"type":"closed"}']) {
      socket.dispatchEvent(new MessageEvent("message", { data }));
    }

    expect(reply).toHaveBeenCalledExactlyOnceWith({ type: "closed" });
  });

  it("says when the socket closes, and closes it when asked", () => {
    const { dispatch, socket, closed } = connect();

    dispatch.close();
    socket.dispatchEvent(new Event("close"));

    expect(socket.close).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });
});
