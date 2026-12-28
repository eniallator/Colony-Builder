import { EventEmitter } from "node:events";
import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Connection } from "./session.ts";

interface FakeServer extends EventEmitter {
  options: { port?: number; maxPayload?: number };
}

const { servers, connections, session, createSession } = vi.hoisted(() => {
  const servers: FakeServer[] = [];
  const connections: Connection[] = [];
  const session = {
    receive: vi.fn((_text: string) => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
  };
  return {
    servers,
    connections,
    session,
    createSession: vi.fn((_services: unknown, connection: Connection) => {
      connections.push(connection);
      return session;
    }),
  };
});

vi.mock("ws", async () => {
  const { EventEmitter } = await import("node:events");

  class WebSocketServer extends EventEmitter {
    readonly options: FakeServer["options"];

    constructor(options: FakeServer["options"]) {
      super();
      this.options = options;
      servers.push(this);
    }
  }

  return { WebSocketServer };
});
vi.mock("./session.ts", () => ({ createSession }));

const config = {
  port: 1234,
  trustProxy: false,
  maxMessageBytes: 100,
  heartbeatMs: 1000,
  roomTtlMs: 1000,
  codeLength: 4,
  joinAttempts: 2,
  joinWindowMs: 1000,
  stunUrls: [],
  turn: undefined,
};
vi.mock("./config.ts", () => ({ readConfig: () => config }));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly send = vi.fn<(data: string) => void>();
  readonly ping = vi.fn<() => void>();
  readonly terminate = vi.fn<() => void>();
}

const connect = async (forwarded?: string) => {
  await import("./index.ts");
  const server = servers.at(-1) ?? raise(new Error("No server was created"));
  const socket = new FakeSocket();
  server.emit("connection", socket, {
    headers: { "x-forwarded-for": forwarded },
    socket: { remoteAddress: "remote" },
  });
  const connection =
    connections.at(-1) ?? raise(new Error("No session was created"));
  return { server, socket, connection };
};

beforeEach(() => {
  servers.length = 0;
  connections.length = 0;
  session.receive.mockClear();
  session.close.mockClear();
  config.trustProxy = false;
  vi.resetModules();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("dispatch server", () => {
  it("listens as configured", async () => {
    const { server } = await connect();

    expect(server.options).toEqual({
      port: config.port,
      maxPayload: config.maxMessageBytes,
    });
  });

  it("gives each connection an id of its own", async () => {
    const { server, connection } = await connect();

    server.emit("connection", new FakeSocket(), { headers: {}, socket: {} });

    expect(connections.at(-1)?.id).not.toBe(connection.id);
    expect(connections.at(-1)?.address).toBe("");
  });

  it("sends what a session says, as JSON, while open", async () => {
    const { socket, connection } = await connect();

    connection.send({ type: "closed" });
    socket.readyState = 3;
    connection.send({ type: "closed" });

    expect(socket.send).toHaveBeenCalledExactlyOnceWith('{"type":"closed"}');
  });

  it.each([
    ["a buffer", Buffer.from("hello")],
    ["several buffers", [Buffer.from("hel"), Buffer.from("lo")]],
  ])("passes on the text of %s", async (_, data) => {
    const { socket } = await connect();

    socket.emit("message", data);

    expect(session.receive).toHaveBeenCalledExactlyOnceWith("hello");
  });

  it("closes the session with the socket", async () => {
    const { socket } = await connect();

    socket.emit("close");
    vi.advanceTimersByTime(10 * config.heartbeatMs);

    expect(session.close).toHaveBeenCalledOnce();
    expect(socket.ping).not.toHaveBeenCalled();
  });

  it("survives an error on a socket", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { socket } = await connect();
    const error = new Error("Too big");

    socket.emit("error", error);

    expect(log).toHaveBeenCalledWith(error);
  });

  it("drops a connection which stops answering", async () => {
    const { socket } = await connect();

    vi.advanceTimersByTime(config.heartbeatMs);
    socket.emit("pong");
    vi.advanceTimersByTime(config.heartbeatMs);
    expect(socket.terminate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(config.heartbeatMs);
    expect(socket.terminate).toHaveBeenCalledOnce();
  });

  it.each([
    ["the socket, unless a proxy is trusted", false, "a, b", "remote"],
    ["what a trusted proxy added", true, "a, b", "b"],
    ["the socket, with nothing from the proxy", true, undefined, "remote"],
  ])("takes the address from %s", async (_, trusted, forwarded, expected) => {
    config.trustProxy = trusted;

    const { connection } = await connect(forwarded);

    expect(connection.address).toBe(expected);
  });
});
