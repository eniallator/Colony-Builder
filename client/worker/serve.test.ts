import type { PlayerSession, SaveStorage } from "@colony-builder/server-core";
import {
  defaultWorldConfig,
  encServerMessage,
  setWorldConfig,
  worldConfigUpdateOf,
  type Time,
} from "@colony-builder/shared";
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

import { serveGame, type WorkerPort, type WorkerScope } from "./serve.ts";

// What the game does is not under test here, only how it is served.
const { game, session } = vi.hoisted(() => {
  const session = { receive: vi.fn(() => true), disconnect: vi.fn() };
  return {
    session,
    game: {
      connect: vi.fn(
        (
          _send: (bytes: Uint8Array<ArrayBuffer>) => void,
          _drop?: () => void
        ): PlayerSession | undefined => session
      ),
      tick: vi.fn((_time: Time) => undefined),
      kick: vi.fn(),
      configure: vi.fn(() => Promise.resolve()),
      save: vi.fn(() => Promise.resolve()),
    },
  };
});
const createGame = vi.hoisted(() => vi.fn());
vi.mock("@colony-builder/server-core", () => ({ createGame }));

const { maxDelta, tps } = defaultWorldConfig.time;
const TICK_MS = 1e3 / tps;
const world = {
  id: "world",
  config: {
    ...defaultWorldConfig,
    player: { startingInventory: {} },
  },
};

const storage: SaveStorage = {
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
};

const colours = () => undefined;

interface FakePort {
  port: WorkerPort;
  postMessage: Mock<WorkerPort["postMessage"]>;
  start: Mock<WorkerPort["start"]>;
  close: Mock<WorkerPort["close"]>;
  // Sends to the worker, resolving once it has been dealt with.
  send: (data: unknown, ports?: WorkerPort[]) => Promise<void>;
  // What the worker has answered, other than the game's own bytes.
  replies: () => unknown[];
}

// Lets whatever waits on the game being made run.
const settle = () => vi.advanceTimersByTimeAsync(0);

const fakePort = (): FakePort => {
  const postMessage = vi.fn<WorkerPort["postMessage"]>();
  const start = vi.fn<WorkerPort["start"]>();
  const close = vi.fn<WorkerPort["close"]>();
  const listen = vi.fn<WorkerPort["addEventListener"]>();

  return {
    port: { postMessage, start, close, addEventListener: listen },
    postMessage,
    start,
    close,
    send: async (data, ports = []) => {
      const [, listener] =
        listen.mock.calls[0] ??
        raise(new Error("No message listener was added"));
      const event = new MessageEvent("message", { data });
      Object.defineProperty(event, "ports", { value: ports });
      void listener(event);
      await settle();
    },
    replies: () =>
      postMessage.mock.calls
        .map(([sent]) => sent)
        .filter(sent => !(sent instanceof Uint8Array)),
  };
};

const serve = () => {
  const addEventListener = vi.fn<WorkerScope["addEventListener"]>();
  const close = vi.fn<WorkerScope["close"]>();
  const storageFor = vi.fn(() => storage);
  serveGame({ addEventListener, close }, storageFor, () =>
    Promise.resolve(colours)
  );

  const [, onConnect] =
    addEventListener.mock.calls[0] ??
    raise(new Error("No connect listener was added"));

  const connect = (): FakePort => {
    const tab = fakePort();
    const event = new MessageEvent("connect");
    Object.defineProperty(event, "ports", { value: [tab.port] });
    onConnect(event);
    return tab;
  };

  return { connect, close, storageFor, onConnect };
};

// A tab which has opened the world.
const playing = async () => {
  const served = serve();
  const tab = served.connect();
  await tab.send({ type: "open", world });
  return { ...served, tab };
};

// A guest of the tab, on a port of their own.
const guestOf = async (tab: FakePort) => {
  const guest = fakePort();
  await tab.send({ type: "guest" }, [guest.port]);
  return guest;
};

beforeEach(() => {
  vi.useFakeTimers();
  session.disconnect.mockClear();
  setWorldConfig(defaultWorldConfig);
  game.connect.mockClear();
  game.tick.mockClear();
  game.save.mockReset().mockResolvedValue(undefined);
  session.receive.mockClear();
  game.kick.mockClear();
  game.configure.mockClear();
  createGame.mockReset().mockResolvedValue(game);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("serveGame", () => {
  it("starts listening to each tab which connects", () => {
    expect(serve().connect().start).toHaveBeenCalledOnce();
  });

  it("ignores other events on the scope", () => {
    expect(() => {
      serve().onConnect(new Event("connect"));
    }).not.toThrow();
  });

  describe("opening a world", () => {
    it("claims the game, and makes it from the world's storage and config", async () => {
      const { tab, storageFor } = await playing();

      expect(tab.replies()).toEqual([{ type: "claimed" }]);
      expect(storageFor).toHaveBeenCalledExactlyOnceWith(world.id);
      expect(createGame).toHaveBeenCalledExactlyOnceWith(
        storage,
        world.config,
        colours
      );
    });

    it("refuses every other tab", async () => {
      const { connect } = await playing();
      const other = connect();

      await other.send({ type: "open", world });

      expect(other.replies()).toEqual([{ type: "refused" }]);
      expect(createGame).toHaveBeenCalledOnce();
    });

    it("holds the claim without a game for a world played elsewhere", async () => {
      const tab = serve().connect();

      await tab.send({ type: "open" });

      expect(tab.replies()).toEqual([{ type: "claimed" }]);
      expect(createGame).not.toHaveBeenCalled();
    });

    it("says when the game can't be made", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      createGame.mockRejectedValue(new Error("broken"));

      const { tab } = await playing();

      expect(tab.replies()).toEqual([
        { type: "claimed" },
        { type: "openFailed" },
      ]);
    });
  });

  describe("bytes", () => {
    it("passes on what the tab sends, even before the game is made", async () => {
      const tab = serve().connect();
      const bytes = Uint8Array.of(4);

      void tab.send({ type: "open", world });
      await tab.send(bytes);

      expect(session.receive).toHaveBeenCalledExactlyOnceWith(bytes);
    });

    it("ignores those of a tab without a session", async () => {
      const { connect } = await playing();

      await connect().send(Uint8Array.of(4));

      expect(session.receive).not.toHaveBeenCalled();
    });

    it("hands what the game sends to the tab, instead of copying it", async () => {
      const { tab } = await playing();
      const [send] = game.connect.mock.calls[0] ?? [];
      const bytes = new Uint8Array(new ArrayBuffer(4));

      send?.(bytes);

      expect(tab.postMessage).toHaveBeenLastCalledWith(bytes, [bytes.buffer]);
    });

    it("ignores anything which is neither bytes nor a request", async () => {
      const { tab } = await playing();

      await tab.send("hello");

      expect(session.receive).not.toHaveBeenCalled();
      expect(tab.replies()).toHaveLength(1);
    });
  });

  describe("guests", () => {
    it("connects each to the game, to send down their own port", async () => {
      const { tab } = await playing();

      const guest = await guestOf(tab);
      const [send] = game.connect.mock.lastCall ?? [];
      const bytes = new Uint8Array(new ArrayBuffer(4));
      send?.(bytes);

      expect(game.connect).toHaveBeenCalledTimes(2);
      expect(guest.start).toHaveBeenCalledOnce();
      expect(guest.postMessage).toHaveBeenCalledExactlyOnceWith(bytes, [
        bytes.buffer,
      ]);
      expect(tab.postMessage).not.toHaveBeenCalledWith(bytes, [bytes.buffer]);
    });

    it("passes on what they send", async () => {
      const { tab } = await playing();
      const guest = await guestOf(tab);
      const bytes = Uint8Array.of(4);

      await guest.send(bytes);

      expect(session.receive).toHaveBeenCalledExactlyOnceWith(bytes);
    });

    it("ends their session when they leave", async () => {
      const { tab } = await playing();
      const guest = await guestOf(tab);

      await guest.send({ type: "leave" });

      expect(session.disconnect).toHaveBeenCalledOnce();
      expect(guest.close).toHaveBeenCalledOnce();
      expect(guest.replies()).toEqual([]);
    });

    it("ignores anything else they send", async () => {
      const { tab } = await playing();
      const guest = await guestOf(tab);

      await guest.send({ type: "close" });

      expect(session.receive).not.toHaveBeenCalled();
      expect(session.disconnect).not.toHaveBeenCalled();
    });

    it("kicks who the tab with the game says to", async () => {
      const { tab, connect } = await playing();

      await connect().send({ type: "kick", id: 1 });
      expect(game.kick).not.toHaveBeenCalled();

      await tab.send({ type: "kick", id: 2 });
      expect(game.kick).toHaveBeenCalledExactlyOnceWith(2);
    });

    it("has nobody to kick without a game", async () => {
      const tab = serve().connect();
      await tab.send({ type: "open" });

      await tab.send({ type: "kick", id: 1 });

      expect(game.kick).not.toHaveBeenCalled();
    });

    it("changes the config for the tab with the game alone", async () => {
      const { tab, connect } = await playing();
      const update = worldConfigUpdateOf(defaultWorldConfig);
      const message = { type: "configure", update };

      await connect().send(message);
      expect(game.configure).not.toHaveBeenCalled();

      await tab.send(message);
      expect(game.configure).toHaveBeenCalledExactlyOnceWith(update);
    });

    it("has nothing to configure without a game", async () => {
      const tab = serve().connect();
      await tab.send({ type: "open" });

      await tab.send({ type: "configure", update: defaultWorldConfig });

      expect(game.configure).not.toHaveBeenCalled();
    });

    it("logs a change which could not be saved", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const error = new Error("Disk full");
      game.configure.mockRejectedValueOnce(error);
      const { tab } = await playing();

      await tab.send({
        type: "configure",
        update: worldConfigUpdateOf(defaultWorldConfig),
      });

      expect(log).toHaveBeenCalledWith(error);
      log.mockRestore();
    });

    it("drops one the game kicks", async () => {
      const { tab } = await playing();
      const guest = await guestOf(tab);
      const [, kick] = game.connect.mock.lastCall ?? [];

      kick?.();

      expect(session.disconnect).toHaveBeenCalledOnce();
      expect(guest.replies()).toEqual([{ type: "dropped", reason: "kicked" }]);
      expect(guest.close).toHaveBeenCalledOnce();
    });

    it("drops one whose message can't be handled", async () => {
      const { tab } = await playing();
      const guest = await guestOf(tab);
      session.receive.mockReturnValueOnce(false);

      await guest.send(Uint8Array.of(4));

      expect(session.disconnect).toHaveBeenCalledOnce();
      expect(guest.replies()).toEqual([
        { type: "dropped", reason: "badMessage" },
      ]);
      expect(guest.close).toHaveBeenCalledOnce();
    });

    it("drops one there is no room for", async () => {
      const { tab } = await playing();
      game.connect.mockReturnValueOnce(undefined);

      const guest = await guestOf(tab);
      await guest.send(Uint8Array.of(4));

      expect(guest.replies()).toEqual([{ type: "dropped", reason: "full" }]);
      const [first] = guest.postMessage.mock.calls[0] ?? [];
      expect(
        first instanceof Uint8Array && encServerMessage.decode(first)
      ).toEqual({ type: "error", error: { type: "serverFull" } });
      expect(guest.close).toHaveBeenCalledOnce();
      expect(session.receive).not.toHaveBeenCalled();
    });

    it("drops one when the tab has no game here", async () => {
      const tab = serve().connect();
      await tab.send({ type: "open" });

      const guest = await guestOf(tab);

      expect(guest.replies()).toEqual([{ type: "dropped", reason: "noGame" }]);
    });

    it("drops one when the game couldn't be made", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      createGame.mockRejectedValue(new Error("broken"));
      const { tab } = await playing();

      const guest = await guestOf(tab);

      expect(guest.replies()).toEqual([{ type: "dropped", reason: "noGame" }]);
    });

    it("are only taken from the tab which has the game", async () => {
      const { connect } = await playing();

      const guest = await guestOf(connect());

      expect(guest.start).not.toHaveBeenCalled();
      expect(game.connect).toHaveBeenCalledOnce();
    });
  });

  describe("ticking", () => {
    it("ticks the game at once, and then on a timer", async () => {
      await playing();
      expect(game.tick).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(TICK_MS - 1);
      expect(game.tick).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1);
      expect(game.tick).toHaveBeenCalledTimes(2);
    });

    it("gives each tick the one clock, kept up to date", async () => {
      await playing();
      vi.advanceTimersByTime(TICK_MS);

      const [first, second] = game.tick.mock.calls.map(([time]) => time);
      expect(second).toBe(first);
      expect(second?.now).toBeGreaterThan(0);
    });

    it("caps a long gap between ticks at the longest step", async () => {
      await playing();
      vi.setSystemTime(Date.now() + 10 * maxDelta * 1e3);

      vi.advanceTimersByTime(TICK_MS);

      const [, time] = game.tick.mock.calls.map(([tickTime]) => tickTime);
      expect(time?.delta).toBeLessThanOrEqual(maxDelta);
    });
  });

  describe("querying", () => {
    it("names no world before one is opened", async () => {
      const tab = serve().connect();

      await tab.send({ type: "query" });

      expect(tab.replies()).toEqual([{ type: "status" }]);
    });

    it("names the world being played", async () => {
      const { connect } = await playing();
      const other = connect();

      await other.send({ type: "query" });

      expect(other.replies()).toEqual([{ type: "status", worldId: world.id }]);
    });
  });

  describe("closing", () => {
    it("saves, stops and closes the scope", async () => {
      const { tab, close } = await playing();

      await tab.send({ type: "close" });
      vi.advanceTimersByTime(2 * TICK_MS);

      expect(game.save).toHaveBeenCalledOnce();
      expect(game.tick).toHaveBeenCalledOnce();
      expect(tab.replies()).toContainEqual({ type: "closed" });
      expect(close).toHaveBeenCalledOnce();
    });

    it("carries on when the save fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      game.save.mockRejectedValue(new Error("full"));
      const { tab, close } = await playing();

      await tab.send({ type: "close" });
      vi.advanceTimersByTime(TICK_MS);

      expect(tab.replies()).toContainEqual({ type: "saveFailed" });
      expect(game.tick).toHaveBeenCalledTimes(2);
      expect(close).not.toHaveBeenCalled();
    });

    it("has nothing to save without a game", async () => {
      const { connect, close } = serve();
      const tab = connect();
      await tab.send({ type: "open" });

      await tab.send({ type: "close" });

      expect(tab.replies()).toContainEqual({ type: "closed" });
      expect(close).toHaveBeenCalledOnce();
    });

    it("is only for the tab which has the game", async () => {
      const { connect, close } = await playing();
      const other = connect();

      await other.send({ type: "close" });

      expect(other.replies()).toEqual([]);
      expect(close).not.toHaveBeenCalled();
    });
  });
});
