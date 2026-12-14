import { EventEmitter } from "node:events";
import type * as ServerCore from "@colony-builder/server-core";
import {
  defaultDataConfig,
  encClientMessage,
  encServerMessage,
  SOCKET_PORT,
  tiles,
  tileToId,
  type WorldGenerator,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { mapFilter, mapFind } from "niall-utils/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface FakeServer extends EventEmitter {
  options: { port?: number; maxPayload?: number; perMessageDeflate?: object };
}

const { servers } = vi.hoisted((): { servers: FakeServer[] } => ({
  servers: [],
}));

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

// The real world generator is slow, and these tests are about the wiring.
vi.mock("@colony-builder/server-core", async importOriginal => {
  const original = await importOriginal<typeof ServerCore>();
  const flatGenerator: WorldGenerator = () => ({
    tiles: Array.from(
      { length: defaultDataConfig.world.regionSideLength ** 2 },
      () => tileToId(tiles[0])
    ),
    structures: new Map(),
  });

  return { ...original, createGame: () => original.createGame(flatGenerator) };
});

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly send = vi.fn<(data: Uint8Array) => void>();
  readonly close = vi.fn<(code: number, reason: string) => void>();
}

const TICK_MS = 1000 / defaultDataConfig.time.tps;

const load = async () => {
  // A fresh copy of the module is loaded, which has no config yet.
  const { setDataConfig } = await import("@colony-builder/shared");
  setDataConfig(defaultDataConfig);
  await import("./index.ts");
  return servers.at(-1) ?? raise(new Error("No server was created"));
};

const connect = (server: FakeServer) => {
  const socket = new FakeSocket();
  server.emit("connection", socket);
  return socket;
};

const moveBytes = (position: [number, number]) =>
  encClientMessage.encode({
    type: "move",
    position: position,
  });

const received = (socket: FakeSocket) =>
  socket.send.mock.calls.map(([data]) => encServerMessage.decode(data));

const playerIdOf = (socket: FakeSocket) =>
  mapFind(received(socket), message =>
    message?.type === "init" ? message.id : null
  ) ?? raise(new Error("No init message was sent"));

const latestEntities = (socket: FakeSocket) =>
  mapFilter(received(socket), message =>
    message?.type === "entities" ? message.snapshot : null
  ).at(-1) ?? raise(new Error("No snapshot was sent"));

const playerX = (socket: FakeSocket) =>
  latestEntities(socket).get(playerIdOf(socket))?.position[0] ??
  raise(new Error("Player not in snapshot"));

const tick = () => {
  vi.advanceTimersByTime(TICK_MS);
};

beforeEach(() => {
  servers.length = 0;
  vi.resetModules();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("server", () => {
  it("listens on the default port", async () => {
    const server = await load();

    expect(server.options.port).toBe(SOCKET_PORT);
  });

  it("limits the size of a message", async () => {
    const server = await load();

    expect(server.options.maxPayload).toBeGreaterThan(0);
  });

  it("compresses what it sends", async () => {
    const server = await load();

    expect(server.options.perMessageDeflate).toBeTruthy();
  });

  it("survives an error on a socket", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const socket = connect(await load());
    const error = new Error("Max payload size exceeded");

    socket.emit("error", error);

    expect(log).toHaveBeenCalledWith(error);
    log.mockRestore();
  });
});

describe("connections", () => {
  it("removes a player when their socket closes", async () => {
    const server = await load();
    const leaver = connect(server);
    const stayer = connect(server);
    const leaverId = playerIdOf(leaver);

    leaver.emit("close");
    tick();

    expect(latestEntities(stayer).has(leaverId)).toBe(false);
    expect(leaver.send).toHaveBeenCalledOnce();
  });

  it("turns away connections beyond a limit, until someone leaves", async () => {
    const server = await load();
    const sockets = Array.from({ length: 1000 }, () => connect(server));
    const first = sockets[0] ?? raise(new Error("No socket"));
    const last = sockets.at(-1) ?? raise(new Error("No socket"));

    expect(first.close).not.toHaveBeenCalled();
    expect(last.close).toHaveBeenCalledOnce();
    expect(last.send).not.toHaveBeenCalled();

    first.emit("close");
    const next = connect(server);

    expect(next.close).not.toHaveBeenCalled();
  });

  it("skips sockets that are not open", async () => {
    const socket = connect(await load());
    socket.readyState = 3;

    tick();

    expect(socket.send).toHaveBeenCalledOnce();
  });
});

describe("ticking", () => {
  it("steps the game every tick", async () => {
    const socket = connect(await load());

    vi.advanceTimersByTime(TICK_MS - 1);
    expect(received(socket)).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(received(socket).map(message => message?.type)).toEqual([
      "init",
      "load",
      "entities",
    ]);
  });

  it("caps a long gap between ticks at MAX_DT of movement", async () => {
    const socket = connect(await load());
    socket.emit("message", moveBytes([1000, 0]));

    vi.setSystemTime(Date.now() + 10 * defaultDataConfig.time.maxDelta * 1000);
    tick();

    expect(playerX(socket)).toBeCloseTo(
      defaultDataConfig.time.maxDelta * defaultDataConfig.player.speed
    );
  });
});

describe("client messages", () => {
  it("passes a message to the game", async () => {
    const socket = connect(await load());

    socket.emit("message", moveBytes([100, 0]));
    tick();

    expect(playerX(socket)).toBeCloseTo(
      defaultDataConfig.player.speed / defaultDataConfig.time.tps
    );
  });

  it("accepts a message split across buffers", async () => {
    const socket = connect(await load());
    const bytes = moveBytes([100, 0]);

    socket.emit("message", [
      Buffer.from(bytes.subarray(0, 3)),
      Buffer.from(bytes.subarray(3)),
    ]);
    tick();

    expect(playerX(socket)).toBeGreaterThan(0);
  });

  it("closes the socket of a message it cannot handle, and carries on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = await load();
    const bad = connect(server);
    const good = connect(server);

    // Not a buffer of any kind, so reading it throws.
    bad.emit("message", Symbol("unreadable"));
    tick();

    expect(log).toHaveBeenCalledOnce();
    expect(bad.close).toHaveBeenCalledOnce();
    expect(good.close).not.toHaveBeenCalled();
    expect(latestEntities(good).size).toBeGreaterThan(0);
    log.mockRestore();
  });
});
