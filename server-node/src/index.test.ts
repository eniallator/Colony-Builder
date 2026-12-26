import { EventEmitter } from "node:events";
import { defaultWorldConfig, type Time } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

interface FakeServer extends EventEmitter {
  options: { port?: number; maxPayload?: number; perMessageDeflate?: object };
}

interface FakeSession {
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
  receive: Mock<(bytes: Uint8Array) => void>;
  disconnect: Mock<() => void>;
}

const { servers, game, sessions } = vi.hoisted(() => {
  const servers: FakeServer[] = [];
  const sessions: FakeSession[] = [];
  const game = {
    // Each connection gets a session of its own, which the tests can look at.
    connect: vi.fn((send: FakeSession["send"]) => {
      const session = {
        receive: vi.fn<(bytes: Uint8Array) => void>(),
        disconnect: vi.fn<() => void>(),
      };
      sessions.push({ send, ...session });
      return session;
    }),
    tick: vi.fn((_time: Time) => undefined),
    save: vi.fn<() => Promise<void>>(),
  };
  return { servers, game, sessions };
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

// What the game does is not under test here, only how it is served.
vi.mock("@colony-builder/server-core", () => ({
  createGame: () => Promise.resolve(game),
}));
vi.mock("./storage.ts", () => ({ fileStorage: vi.fn() }));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly send = vi.fn<(data: Uint8Array) => void>();
  readonly close = vi.fn<(code: number, reason: string) => void>();
}

const { maxDelta, tps } = defaultWorldConfig.time;
const TICK_MS = 1000 / tps;

const load = async () => {
  // A fresh copy of the module is loaded, which has no config yet.
  const { setWorldConfig } = await import("@colony-builder/shared");
  setWorldConfig(defaultWorldConfig);
  await import("./index.ts");
  return servers.at(-1) ?? raise(new Error("No server was created"));
};

// A socket connected to the server, and the session the game gave it.
const connect = (server: FakeServer) => {
  const socket = new FakeSocket();
  server.emit("connection", socket);
  return { socket, session: sessions.at(-1) };
};

beforeEach(() => {
  servers.length = 0;
  sessions.length = 0;
  game.connect.mockClear();
  game.tick.mockClear();
  game.save.mockReset().mockResolvedValue(undefined);
  // Only the listeners each load adds are wanted.
  process.removeAllListeners("SIGINT");
  process.removeAllListeners("SIGTERM");
  vi.resetModules();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("server", () => {
  it.each([
    ["the port in the environment", "1234", 1234],
    ["port 8080 when the environment has none", undefined, 8080],
    ["port 8080 when the environment's is empty", "", 8080],
  ])("listens on %s", async (_, port, expected) => {
    vi.stubEnv("PORT", port);

    const server = await load();

    expect(server.options.port).toBe(expected);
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
    const { socket } = connect(await load());
    const error = new Error("Max payload size exceeded");

    socket.emit("error", error);

    expect(log).toHaveBeenCalledWith(error);
    log.mockRestore();
  });
});

describe("shutting down", () => {
  // Stands in for ending the process, which the test has to outlive.
  const stubExit = () =>
    vi.spyOn(process, "exit").mockImplementation(() => {
      // as-never-needed: a mock of `exit` must be typed to never return
      return undefined as never;
    });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["SIGINT", "SIGTERM"])("saves the game on %s", async signal => {
    const exit = stubExit();
    await load();

    process.emit(signal);
    await vi.advanceTimersByTimeAsync(0);

    expect(game.save).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });

  it("ends even when the save fails", async () => {
    const exit = stubExit();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("Disk full");
    game.save.mockRejectedValue(error);
    await load();

    process.emit("SIGINT");
    await vi.advanceTimersByTimeAsync(0);

    expect(log).toHaveBeenCalledWith(error);
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe("connections", () => {
  it("connects each socket to the game, to send what the game sends", async () => {
    const server = await load();
    const { socket, session } = connect(server);
    const bytes = new Uint8Array(new ArrayBuffer(2));

    session?.send(bytes);

    expect(game.connect).toHaveBeenCalledOnce();
    expect(socket.send).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("sends what is meant for one socket to that socket alone", async () => {
    const server = await load();
    const [first, second] = [connect(server), connect(server)];
    const [forFirst, forSecond] = [1, 2].map(value => {
      const bytes = new Uint8Array(new ArrayBuffer(1));
      bytes[0] = value;
      return bytes;
    });

    second.session?.send(forSecond ?? raise(new Error("No bytes")));
    first.session?.send(forFirst ?? raise(new Error("No bytes")));

    expect(first.socket.send.mock.calls).toEqual([[forFirst]]);
    expect(second.socket.send.mock.calls).toEqual([[forSecond]]);
  });

  it("passes each socket's message to that socket's session alone", async () => {
    const server = await load();
    const [first, second] = [connect(server), connect(server)];

    second.socket.emit("message", Uint8Array.of(2));

    expect(first.session?.receive).not.toHaveBeenCalled();
    expect(second.session?.receive).toHaveBeenCalledOnce();
  });

  it("skips sockets that are not open", async () => {
    const { socket, session } = connect(await load());
    socket.readyState = 3;

    session?.send(new Uint8Array(new ArrayBuffer(2)));

    expect(socket.send).not.toHaveBeenCalled();
  });

  it("removes a player when their socket closes", async () => {
    const server = await load();
    const leaver = connect(server);
    const stayer = connect(server);

    leaver.socket.emit("close");

    expect(leaver.session?.disconnect).toHaveBeenCalledOnce();
    expect(stayer.session?.disconnect).not.toHaveBeenCalled();
  });

  it("turns away connections beyond a limit, until someone leaves", async () => {
    const server = await load();
    const connections = Array.from({ length: 1000 }, () => connect(server));
    const first = connections[0] ?? raise(new Error("No socket"));
    const last = connections.at(-1) ?? raise(new Error("No socket"));

    expect(first.socket.close).not.toHaveBeenCalled();
    expect(last.socket.close).toHaveBeenCalledOnce();
    expect(game.connect.mock.calls.length).toBeLessThan(connections.length);

    first.socket.emit("close");
    const next = connect(server);

    expect(next.socket.close).not.toHaveBeenCalled();
  });
});

describe("ticking", () => {
  it("steps the game at once, and then every tick", async () => {
    await load();
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TICK_MS - 1);
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(game.tick).toHaveBeenCalledTimes(2);
  });

  it("caps a long gap between ticks at the longest step", async () => {
    await load();
    vi.setSystemTime(Date.now() + 10 * maxDelta * 1000);

    vi.advanceTimersByTime(TICK_MS);

    const [, time] = game.tick.mock.calls.map(([tickTime]) => tickTime);
    expect(time?.delta).toBeLessThanOrEqual(maxDelta);
  });
});

describe("client messages", () => {
  it("passes a message to the game", async () => {
    const { socket, session } = connect(await load());
    const bytes = Uint8Array.of(1, 2, 3);

    socket.emit("message", bytes);

    expect([...(session?.receive.mock.calls[0]?.[0] ?? [])]).toEqual([1, 2, 3]);
  });

  it("accepts a message split across buffers", async () => {
    const { socket, session } = connect(await load());

    socket.emit("message", [Buffer.of(1, 2), Buffer.of(3)]);

    expect([...(session?.receive.mock.calls[0]?.[0] ?? [])]).toEqual([1, 2, 3]);
  });

  it("closes the socket of a message it cannot handle, and carries on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = await load();
    const bad = connect(server);
    const good = connect(server);

    // Not a buffer of any kind, so reading it throws.
    bad.socket.emit("message", Symbol("unreadable"));
    good.socket.emit("message", Uint8Array.of(1));

    expect(log).toHaveBeenCalledOnce();
    expect(bad.socket.close).toHaveBeenCalledOnce();
    expect(good.socket.close).not.toHaveBeenCalled();
    expect(good.session?.receive).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
